-- Private seed-only offer/receipt ledger. No direct client table access and no realtime publication.
create table farm_activity_private.seed_gift_preferences (
 player_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false
);
create table farm_activity_private.seed_gift_offers (
 id uuid primary key,
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 room_id uuid not null references auth.users(id) on delete cascade,
 seed_id text not null check(seed_id ~ '^(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$'),
 quantity integer not null check(quantity between 1 and 99),
 sender_revision bigint not null,
 sender_gift_revision bigint not null,
 sender_reset text,
 sender_stock bigint not null,
 status text not null default 'pending' check(status in ('pending','accepted','rejected','cancelled','expired')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 check(sender_id<>recipient_id)
);
create index seed_gift_sender on farm_activity_private.seed_gift_offers(sender_id,created_at desc);
create index seed_gift_recipient on farm_activity_private.seed_gift_offers(recipient_id,expires_at desc);
alter table farm_activity_private.seed_gift_preferences enable row level security;
alter table farm_activity_private.seed_gift_offers enable row level security;
revoke all on farm_activity_private.seed_gift_preferences,farm_activity_private.seed_gift_offers from public,anon,authenticated;

create function farm_activity_private.seed_gift_player(p_player uuid,p_room uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join public.profiles p on p.id=u.id
  join public.farm_presence m on m.player_id=u.id
  where u.id=p_player and not p.is_admin and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from public.farm_staff s where s.player_id=u.id)
    and m.map_owner=p_room and m.seen_at>now()-interval '15 seconds'
    and farm_activity_private.online(u.id)
    and (u.id=p_room or (exists(select 1 from public.coop_members c where c.owner_id=p_room and c.member_id=u.id and c.seen_at>now()-interval '30 seconds')
      and exists(select 1 from public.friend_requests f where f.status='accepted' and ((f.sender_id=u.id and f.recipient_id=p_room) or (f.recipient_id=u.id and f.sender_id=p_room))))))
$$;
create function farm_activity_private.seed_gift_lock(a uuid,b uuid) returns void
language plpgsql set search_path='' as $$
begin
 if a::text<b::text then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(b::text,0));
 else
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(b::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,0));
 end if;
end $$;
create function farm_activity_private.seed_gift_inventory(state jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select case when jsonb_typeof(state->'seedInventory')='object' then state->'seedInventory'
  else jsonb_build_object('turnip-lv1',coalesce((state->>'seeds')::bigint,0)) end
$$;
-- Only request participants receive details; no recipient inventory is returned.
create function farm_activity_private.seed_gift_result(o farm_activity_private.seed_gift_offers,me uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'sender',o.sender_id,'recipient',o.recipient_id,'room',o.room_id,
  'senderName',(select username from public.profiles where id=o.sender_id),
  'recipientName',(select username from public.profiles where id=o.recipient_id),
  'seed',o.seed_id,'quantity',o.quantity,
  'status',case when o.status='pending' and o.expires_at<=clock_timestamp() then 'expired' else o.status end,
  'expiresAt',o.expires_at,
  'state',case when o.status='accepted' then (select snapshot from public.farms where owner_id=me) else null end)
 where me in (o.sender_id,o.recipient_id)
$$;
revoke all on function farm_activity_private.seed_gift_player(uuid,uuid),farm_activity_private.seed_gift_lock(uuid,uuid),
 farm_activity_private.seed_gift_inventory(jsonb),farm_activity_private.seed_gift_result(farm_activity_private.seed_gift_offers,uuid) from public,anon,authenticated;

create function public.farm_seed_gift_preference(p_enabled boolean default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now())) then raise exception 'Sign in required' using errcode='42501';end if;
 if p_enabled is not null then
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
   insert into farm_activity_private.seed_gift_preferences values(me,p_enabled)
      on conflict(player_id) do update set enabled=excluded.enabled;
   if not p_enabled then
     update farm_activity_private.seed_gift_offers set status='rejected'
       where recipient_id=me and status='pending';
   end if;
 end if;
 return coalesce((select enabled from farm_activity_private.seed_gift_preferences where player_id=me),false);
end $$;

create function public.farm_seed_gift_offer(p_id uuid,p_recipient uuid,p_room uuid,p_seed text,p_quantity integer,
 p_revision bigint,p_gift_revision bigint,p_reset text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); o farm_activity_private.seed_gift_offers%rowtype; s jsonb; stock bigint; stamp timestamptz;
begin
 if me is null or p_id is null or p_recipient is null or p_room is null or me=p_recipient
  or p_quantity is null or p_quantity not between 1 and 99 or p_seed is null
  or p_seed !~ '^(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$' then raise exception 'Invalid gift';end if;
 perform 1 from public.coop_rooms where owner_id=p_room for share;
 if not found then raise exception 'Room closed';end if;
 perform farm_activity_private.seed_gift_lock(me,p_recipient);
 select * into o from farm_activity_private.seed_gift_offers where id=p_id;
 if found then
   if (o.sender_id,o.recipient_id,o.room_id,o.seed_id,o.quantity) is distinct from (me,p_recipient,p_room,p_seed,p_quantity)
   then raise exception 'Gift request mismatch';end if;
   return farm_activity_private.seed_gift_result(o,me);
 end if;
 if not farm_activity_private.seed_gift_player(me,p_room) or not farm_activity_private.seed_gift_player(p_recipient,p_room)
 then raise exception 'Players not in same active room';end if;
 if not exists(select 1 from farm_activity_private.seed_gift_preferences where player_id=p_recipient and enabled)
 then raise exception 'Player does not accept gifts';end if;
 if not exists(select 1 from public.crop_level_settings where crop_id=split_part(p_seed,'-lv',1) and level=right(p_seed,1)::int)
 then raise exception 'Invalid seed';end if;
 stamp:=clock_timestamp();
 if exists(select 1 from farm_activity_private.seed_gift_offers where status='pending' and expires_at>stamp
  and (sender_id in(me,p_recipient) or recipient_id in(me,p_recipient))) then raise exception 'Gift already pending';end if;
 if exists(select 1 from farm_activity_private.seed_gift_offers where sender_id=me and created_at>stamp-interval '15 seconds')
 then raise exception 'Gift cooldown';end if;
 select snapshot into s from public.farms where owner_id=me for update;
 if s is null or s->>'resetToken' is distinct from p_reset
  or coalesce((s->>'adminRevision')::bigint,0) is distinct from p_revision
  or coalesce((s->>'seedGiftRevision')::bigint,0) is distinct from p_gift_revision then raise exception 'Admin update pending';end if;
 stock:=coalesce((farm_activity_private.seed_gift_inventory(s)->>p_seed)::bigint,0);
 if stock<p_quantity then raise exception 'Not enough seeds';end if;
 insert into farm_activity_private.seed_gift_offers(id,sender_id,recipient_id,room_id,seed_id,quantity,sender_revision,sender_gift_revision,sender_reset,sender_stock,expires_at)
 values(p_id,me,p_recipient,p_room,p_seed,p_quantity,p_revision,p_gift_revision,p_reset,stock,stamp+interval '20 seconds') returning * into o;
 delete from farm_activity_private.seed_gift_offers where sender_id=me and created_at<stamp-interval '7 days';
 return farm_activity_private.seed_gift_result(o,me);
end $$;

create function public.farm_seed_gift_status(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); o farm_activity_private.seed_gift_offers%rowtype;
begin
 select * into o from farm_activity_private.seed_gift_offers where id=p_id and me in(sender_id,recipient_id);
 if not found then raise exception 'Gift not found' using errcode='42501';end if;
 return farm_activity_private.seed_gift_result(o,me);
end $$;

create function public.farm_seed_gift_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); o farm_activity_private.seed_gift_offers%rowtype;
begin
 select * into o from farm_activity_private.seed_gift_offers where id=p_id and me=sender_id;
 if not found then raise exception 'Gift not found' using errcode='42501';end if;
 perform farm_activity_private.seed_gift_lock(o.sender_id,o.recipient_id);
 select * into o from farm_activity_private.seed_gift_offers where id=p_id for update;
 if o.status='pending' then update farm_activity_private.seed_gift_offers set status=case when expires_at<=clock_timestamp() then 'expired' else 'cancelled' end where id=p_id returning * into o;end if;
 return farm_activity_private.seed_gift_result(o,me);
end $$;

create function public.farm_seed_gift_answer(p_id uuid,p_accept boolean,p_revision bigint,p_gift_revision bigint,p_reset text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); o farm_activity_private.seed_gift_offers%rowtype; giver jsonb; receiver jsonb; gi jsonb; ri jsonb; gqty bigint;rqty bigint; room_open boolean;
begin
 select * into o from farm_activity_private.seed_gift_offers where id=p_id and recipient_id=me;
 if not found then raise exception 'Gift not found' using errcode='42501';end if;
 perform 1 from public.coop_rooms where owner_id=o.room_id for share;
 room_open:=found;
 perform farm_activity_private.seed_gift_lock(o.sender_id,o.recipient_id);
 select * into o from farm_activity_private.seed_gift_offers where id=p_id for update;
 if o.status<>'pending' then return farm_activity_private.seed_gift_result(o,me);end if;
 if o.expires_at<=clock_timestamp() then
  update farm_activity_private.seed_gift_offers set status='expired' where id=p_id returning * into o;
  return farm_activity_private.seed_gift_result(o,me);
 end if;
 if p_accept is distinct from true or not room_open
  or not farm_activity_private.seed_gift_player(me,o.room_id) or not farm_activity_private.seed_gift_player(o.sender_id,o.room_id)
  or not exists(select 1 from farm_activity_private.seed_gift_preferences where player_id=me and enabled) then
  update farm_activity_private.seed_gift_offers set status='rejected' where id=p_id returning * into o;
  return farm_activity_private.seed_gift_result(o,me);
 end if;
 -- Both advisory locks precede row locks. All existing farm transactions use
 -- the same account locks/order. No inventory is changed before this point.
 select snapshot into giver from public.farms where owner_id=o.sender_id for update;
 select snapshot into receiver from public.farms where owner_id=me for update;
 if receiver is null or receiver->>'resetToken' is distinct from p_reset
  or coalesce((receiver->>'adminRevision')::bigint,0) is distinct from p_revision
  or coalesce((receiver->>'seedGiftRevision')::bigint,0) is distinct from p_gift_revision then raise exception 'Admin update pending';end if;
 gi:=farm_activity_private.seed_gift_inventory(giver);ri:=farm_activity_private.seed_gift_inventory(receiver);
 gqty:=coalesce((gi->>o.seed_id)::bigint,0);rqty:=coalesce((ri->>o.seed_id)::bigint,0);
 -- Cancel if giver's server state changed after offer, even from a second tab.
 if giver is null or giver->>'resetToken' is distinct from o.sender_reset
  or coalesce((giver->>'adminRevision')::bigint,0)<>o.sender_revision
  or coalesce((giver->>'seedGiftRevision')::bigint,0)<>o.sender_gift_revision
  or gqty<>o.sender_stock or gqty<o.quantity or rqty<0 or rqty+o.quantity>2147483647 then
  update farm_activity_private.seed_gift_offers set status='rejected' where id=p_id returning * into o;
  return farm_activity_private.seed_gift_result(o,me);
 end if;
 gi:=jsonb_set(gi,array[o.seed_id],to_jsonb(gqty-o.quantity));
 ri:=jsonb_set(ri,array[o.seed_id],to_jsonb(rqty+o.quantity));
 giver:=(giver-'adminItem')||jsonb_build_object('seedInventory',gi,'seeds',coalesce((gi->>'turnip-lv1')::bigint,0),
  'adminRevision',o.sender_revision+1,'seedGiftRevision',o.sender_gift_revision+1,'saveSource','seed-gift');
 receiver:=(receiver-'adminItem')||jsonb_build_object('seedInventory',ri,'seeds',coalesce((ri->>'turnip-lv1')::bigint,0),
  'adminRevision',p_revision+1,'seedGiftRevision',p_gift_revision+1,'saveSource','seed-gift');
 update public.farms set snapshot=giver,updated_at=now() where owner_id=o.sender_id;
 update public.farms set snapshot=receiver,updated_at=now() where owner_id=me;
 update farm_activity_private.seed_gift_offers set status='accepted' where id=p_id returning * into o;
 return farm_activity_private.seed_gift_result(o,me);
end $$;

revoke all on function public.farm_seed_gift_preference(boolean), public.farm_seed_gift_offer(uuid,uuid,uuid,text,integer,bigint,bigint,text),
 public.farm_seed_gift_status(uuid),public.farm_seed_gift_cancel(uuid),public.farm_seed_gift_answer(uuid,boolean,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.farm_seed_gift_preference(boolean), public.farm_seed_gift_offer(uuid,uuid,uuid,text,integer,bigint,bigint,text),
 public.farm_seed_gift_status(uuid),public.farm_seed_gift_cancel(uuid),public.farm_seed_gift_answer(uuid,boolean,bigint,bigint,text) to authenticated;

-- Explicit gift revision acknowledgement protects stale/old apps even if they
-- received adminRevision through a delayed event. Old clients cannot overwrite
-- a gifted inventory since they do not carry the new server-owned marker.
do $migration$
declare original text; changed text;
begin
 original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
 changed:=replace(original,$old$state:=state||jsonb_build_object('saveSource',source);$old$,
 $new$if source='seed-gift' then raise exception 'Invalid save source';end if;
 if coalesce((old_state->>'seedGiftRevision')::bigint,0)<>coalesce((state->>'seedGiftRevision')::bigint,0)
 then raise exception 'Seed gift update pending. Refresh game.';end if;
 state:=state-'seedGiftRevision';
 if old_state ? 'seedGiftRevision' then state:=state||jsonb_build_object('seedGiftRevision',old_state->'seedGiftRevision');end if;
 state:=state||jsonb_build_object('saveSource',source);$new$);
 if changed=original then raise exception 'Missing save source guard';end if;
 execute changed;
end $migration$;
