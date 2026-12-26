-- Staff visits are read-only, independent of friendship and co-op membership.
-- No change to farm snapshots, rooms, friendship, crop bonuses or realtime publication.
create table farm_activity_private.staff_walkers (
  staff_id uuid primary key references public.farm_staff(player_id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  map_owner uuid not null references public.farms(owner_id) on delete cascade,
  x numeric not null,
  y numeric not null,
  hidden boolean not null default true,
  expires_at timestamptz not null
);
alter table farm_activity_private.staff_walkers enable row level security;
revoke all on farm_activity_private.staff_walkers from public, anon, authenticated;

create function farm_activity_private.can_walk() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.farm_staff s join auth.users u on u.id=s.player_id
    where s.player_id=auth.uid() and (u.banned_until is null or u.banned_until <= now()))
$$;

create function farm_activity_private.active_map(p_player uuid,p_map uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select p_map=p_player or exists(select 1 from public.coop_members m
    where m.member_id=p_player and m.owner_id=p_map and m.seen_at>now()-interval '30 seconds')
$$;

create function farm_activity_private.online(p_player uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from farm_activity_private.sessions s
    where s.user_id=p_player and s.expires_at>now())
$$;

create function public.farm_staff_roster() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not farm_activity_private.can_walk() then raise exception 'Staff only' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.username,'online',status.online,
    'warpable',status.online and coalesce(o.seen_at>now()-interval '15 seconds'
      and farm_activity_private.active_map(p.id,o.map_owner)
      and exists(select 1 from public.farms f where f.owner_id=o.map_owner),false))
    order by status.online desc,p.username)
    from public.profiles p join auth.users u on u.id=p.id
    left join public.farm_presence o on o.player_id=p.id
    cross join lateral (select (u.banned_until is null or u.banned_until<=now())
      and farm_activity_private.online(p.id) as online) status
    where not p.is_admin and not exists(select 1 from public.farm_staff s where s.player_id=p.id)), '[]'::jsonb);
end $$;

-- Reuses the existing player heartbeat; idle players do not gain a background
-- subscription, a new request, or messages in the Realtime publication.
create function public.farm_publish_presence_with_staff(px numeric,py numeric,room uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); region uuid:=coalesce(room,me);
begin
  if me is null then raise exception 'Sign in required' using errcode='42501'; end if;
  perform public.farm_publish_presence(px,py,room);
  if not exists(select 1 from farm_activity_private.staff_walkers w where w.map_owner=region and not w.hidden and w.expires_at>now()) then return '[]'::jsonb; end if;
  if public.farm_is_staff() or not farm_activity_private.active_map(me,region)
    or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',w.staff_id,'name',p.username,'x',w.x,'y',w.y))
    from farm_activity_private.staff_walkers w join public.profiles p on p.id=w.staff_id
    join auth.users u on u.id=w.staff_id join public.farm_presence t on t.player_id=w.target_id
    join auth.users tu on tu.id=w.target_id
    where w.map_owner=region and t.map_owner=region and t.seen_at>now()-interval '15 seconds'
    and farm_activity_private.online(w.target_id) and farm_activity_private.active_map(w.target_id,region)
    and (tu.banned_until is null or tu.banned_until<=now())
    and not w.hidden and w.expires_at>now() and (u.banned_until is null or u.banned_until<=now())), '[]'::jsonb);
end $$;

create function public.farm_staff_walk(p_target uuid,p_map uuid default null,
  px numeric default null,py numeric default null,p_hidden boolean default false,p_revision text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); t record; state jsonb; revision text; peers jsonb;
begin
  if not farm_activity_private.can_walk() then raise exception 'Staff only' using errcode='42501'; end if;
  select p.id,p.username,o.map_owner,o.x,o.y into t
  from public.profiles p join public.farm_presence o on o.player_id=p.id
  join auth.users u on u.id=p.id
  where p.id=p_target and not p.is_admin and not exists(select 1 from public.farm_staff s where s.player_id=p.id)
    and (u.banned_until is null or u.banned_until<=now()) and farm_activity_private.online(p.id)
    and o.seen_at>now()-interval '15 seconds' and farm_activity_private.active_map(p.id,o.map_owner);
  if not found then raise exception 'Player offline or not in game'; end if;
  if p_map is not null and p_map<>t.map_owner then raise exception 'Player changed map'; end if;
  select jsonb_build_object('plots',coalesce(f.snapshot->'plots','[]'::jsonb),
    'houseLevel',coalesce(f.snapshot->'houseLevel','1'::jsonb)) into state
    from public.farms f where f.owner_id=t.map_owner;
  if state is null then raise exception 'Farm not found'; end if;
  revision:=md5(state::text);
  if p_map is null then
    -- Lookup alone never makes the staff member visible.
    delete from farm_activity_private.staff_walkers where staff_id=me;
  else
    if px is null or py is null or px not between 0 and 2560 or py not between 0 and 1440 then raise exception 'Invalid position'; end if;
    insert into farm_activity_private.staff_walkers(staff_id,target_id,map_owner,x,y,hidden,expires_at)
    values(me,p_target,t.map_owner,px,py,coalesce(p_hidden,true),now()+interval '7 seconds')
    on conflict(staff_id) do update set target_id=excluded.target_id,map_owner=excluded.map_owner,
      x=excluded.x,y=excluded.y,hidden=excluded.hidden,expires_at=excluded.expires_at;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.username,'x',o.x,'y',o.y,'outfit',c.selected)), '[]'::jsonb)
    into peers from public.farm_presence o join public.profiles p on p.id=o.player_id
    join auth.users u on u.id=p.id left join public.farm_characters c on c.owner_id=p.id
    where o.map_owner=t.map_owner and o.seen_at>now()-interval '15 seconds'
      and not p.is_admin and not exists(select 1 from public.farm_staff s where s.player_id=p.id)
      and (u.banned_until is null or u.banned_until<=now())
      and farm_activity_private.online(p.id) and farm_activity_private.active_map(p.id,o.map_owner);
  return jsonb_build_object('id',t.id,'name',t.username,'map',t.map_owner,'x',t.x,'y',t.y,
    'revision',revision,'state',case when p_revision is distinct from revision then state else null end,'peers',peers);
end $$;

create function public.farm_staff_walk_leave() returns void
language sql security definer set search_path='' as $$
  delete from farm_activity_private.staff_walkers where staff_id=auth.uid()
$$;

revoke all on function farm_activity_private.can_walk(),farm_activity_private.active_map(uuid,uuid),
  farm_activity_private.online(uuid) from public,anon,authenticated;
revoke all on function public.farm_staff_roster(),public.farm_publish_presence_with_staff(numeric,numeric,uuid),
  public.farm_staff_walk(uuid,uuid,numeric,numeric,boolean,text),public.farm_staff_walk_leave() from public,anon,authenticated;
grant execute on function public.farm_staff_roster(),public.farm_publish_presence_with_staff(numeric,numeric,uuid),
  public.farm_staff_walk(uuid,uuid,numeric,numeric,boolean,text),public.farm_staff_walk_leave() to authenticated;
