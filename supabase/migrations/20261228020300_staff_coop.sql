-- Staff join the same existing Co-op room; only friendship is bypassed.
-- The ordinary room lock, capacity, lease, action and save guards remain intact.
do $migration$
declare sig regprocedure; def text; changed text; guard text;
  expected int; hits int;
begin
  guard := 'not exists\(select 1 from public\.friend_requests f where f\.status=''accepted'' and\s+\(\(f\.sender_id=me and f\.recipient_id=target\) or \(f\.recipient_id=me and f\.sender_id=target\)\)\)';
  foreach sig in array array[
    'public.coop_join(uuid)'::regprocedure,
    'public.coop_request(uuid,text,integer,integer,text)'::regprocedure,
    'public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure,
    'public.coop_water_batch(uuid,jsonb,text)'::regprocedure,
    'public.coop_harvest_batch(uuid,jsonb,text)'::regprocedure
  ] loop
    def:=pg_get_functiondef(sig);
    expected:=case when sig::text like '%_batch(%' then 2 else 1 end;
    select count(*) into hits from regexp_matches(def,guard,'g');
    if hits<>expected then raise exception 'Missing or ambiguous friendship guard in %: %',sig,hits; end if;
    changed:=regexp_replace(def,guard,'(not farm_activity_private.can_walk() and \&)', 'g');
    if def=changed then raise exception 'Staff friendship patch failed: %',sig; end if;
    execute changed;
  end loop;
end $migration$;

-- Staff may read only the farm they have an active normal membership for.
-- RLS checks role/ban on each query, so a revoked role loses access immediately.
create function farm_activity_private.staff_coop_member(p_owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select farm_activity_private.can_walk() and exists (
    select 1 from public.coop_members m join public.coop_rooms r on r.owner_id=m.owner_id
    where m.owner_id=p_owner and m.member_id=auth.uid() and m.seen_at>now()-interval '30 seconds'
  )
$$;
revoke all on function farm_activity_private.staff_coop_member(uuid) from public,anon,authenticated;
grant execute on function farm_activity_private.staff_coop_member(uuid) to authenticated;
create policy "Staff can read joined Co-op farm" on public.farms for select to authenticated
  using (farm_activity_private.staff_coop_member(owner_id));
create policy "Staff can read joined Co-op room" on public.coop_rooms for select to authenticated
  using (farm_activity_private.staff_coop_member(owner_id));

-- Resolve a live player's actual open map, not their own offline farmhouse.
-- A closed solo farm remains available only via the legacy read-only visitor.
create function public.farm_staff_coop_target(p_target uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare out_state jsonb;
begin
  if not farm_activity_private.can_walk() then raise exception 'Staff only' using errcode='42501'; end if;
  select jsonb_build_object('map',o.map_owner,'name',host.username,'x',o.x,'y',o.y) into out_state
    from public.profiles p join auth.users u on u.id=p.id
    join public.farm_presence o on o.player_id=p.id
    join public.coop_rooms r on r.owner_id=o.map_owner
    join public.farms f on f.owner_id=o.map_owner
    join public.profiles host on host.id=o.map_owner
    where p.id=p_target and p.id<>auth.uid() and o.map_owner<>auth.uid()
      and not p.is_admin and not exists(select 1 from public.farm_staff s where s.player_id=p.id)
      and (u.banned_until is null or u.banned_until<=now()) and farm_activity_private.online(p.id)
      and o.seen_at>now()-interval '15 seconds' and farm_activity_private.active_map(p.id,o.map_owner);
  if out_state is null then raise exception 'Player offline or Co-op room closed'; end if;
  return out_state;
end $$;
revoke all on function public.farm_staff_coop_target(uuid) from public,anon,authenticated;
grant execute on function public.farm_staff_coop_target(uuid) to authenticated;

-- Preserve legacy warpable for old clients while showing open Co-op capability.
create or replace function public.farm_staff_roster() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not farm_activity_private.can_walk() then raise exception 'Staff only' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.username,'online',status.online,
    'warpable',status.online and coalesce(o.seen_at>now()-interval '15 seconds'
      and farm_activity_private.active_map(p.id,o.map_owner)
      and exists(select 1 from public.farms f where f.owner_id=o.map_owner),false),
    'coopWarpable',status.online and coalesce(o.seen_at>now()-interval '15 seconds'
      and o.map_owner<>auth.uid() and farm_activity_private.active_map(p.id,o.map_owner)
      and exists(select 1 from public.farms f where f.owner_id=o.map_owner)
      and exists(select 1 from public.coop_rooms r where r.owner_id=o.map_owner),false))
    order by status.online desc,p.username)
    from public.profiles p join auth.users u on u.id=p.id
    left join public.farm_presence o on o.player_id=p.id
    cross join lateral (select (u.banned_until is null or u.banned_until<=now())
      and farm_activity_private.online(p.id) as online) status
    where not p.is_admin and not exists(select 1 from public.farm_staff s where s.player_id=p.id)), '[]'::jsonb);
end $$;
