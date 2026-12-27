-- Self-only in-game staff grant. No change to admin_farm_item targeting policy.
-- This migration adds no inventory, prices, rewards, or player-row writes.
create table farm_activity_private.staff_self_grant_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  item text not null,
  quantity integer not null,
  granted_at timestamptz not null default now(),
  primary key(owner_id,request_id)
);
alter table farm_activity_private.staff_self_grant_receipts enable row level security;
revoke all on farm_activity_private.staff_self_grant_receipts from public,anon,authenticated;

create function public.farm_staff_grant_self(p_item text,p_quantity integer,p_request_id uuid,
  p_revision bigint,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; inventory jsonb; key text; item_id text;
  owned jsonb; capacity bigint:=1000000; current_count bigint; next_count bigint;
  receipt farm_activity_private.staff_self_grant_receipts%rowtype;
begin
  if not farm_activity_private.can_walk() then raise exception 'Staff only' using errcode='42501';end if;
  if p_request_id is null or p_item is null or p_quantity is null or p_quantity not between 1 and 1000000
    then raise exception 'Invalid quantity';end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  if not farm_activity_private.can_walk() then raise exception 'Staff only' using errcode='42501';end if;
  if exists(select 1 from farm_activity_private.staff_walkers w where w.staff_id=me and w.expires_at>now())
    or exists(select 1 from public.coop_members m where m.member_id=me and m.owner_id<>me and m.seen_at>now()-interval '30 seconds')
    then raise exception 'Return to own farm first';end if;
  select f.snapshot into state from public.farms f where f.owner_id=me for update;
  if state is null then raise exception 'Farm missing';end if;
  if state->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.';end if;
  select * into receipt from farm_activity_private.staff_self_grant_receipts r where r.owner_id=me and r.request_id=p_request_id;
  if found then
    if (receipt.item,receipt.quantity) is distinct from (p_item,p_quantity) then raise exception 'Grant request mismatch';end if;
    return jsonb_build_object('state',state,'requestId',p_request_id,'item',p_item,'quantity',p_quantity);
  end if;
  if coalesce((state->>'adminRevision')::bigint,0) is distinct from p_revision then raise exception 'Admin update pending';end if;
  item_id:=split_part(p_item,':',2);
  if p_item ~ '^seed:(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$' then
    key:='seedInventory';
    inventory:=coalesce(state->key,jsonb_build_object('turnip-lv1',coalesce((state->>'seeds')::int,0)));
  elsif p_item ~ '^item:(turnip|potato|carrot|tomato|pumpkin|egg|bacon|milk|chicken-feed|pig-feed|cow-feed|wing01|wing02|santa-hat|fish-carp|fish-snakehead|fish-tilapia|wooden-rod|fishing-bait|shop-coupon|firefly-aura|sakura-wings|star-halo|crop-thief-(turnip|potato|carrot|tomato|pumpkin))$' then
    -- New cosmetics may only be granted once the server-side cosmetic save guard is installed.
    if item_id in ('firefly-aura','sakura-wings','star-halo') and position('firefly-aura' in pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure))=0
      then raise exception 'Cosmetic catalog unavailable';end if;
    key:='harvestInventory';
    inventory:=coalesce(state->key,jsonb_build_object('turnip',coalesce((state->>'turnips')::int,0)));
  elsif p_item ~ '^hoe:(stone|iron|diamond)$' then
    key:='hoeCharges';capacity:=case item_id when 'stone' then 25 when 'iron' then 100 else 500 end;
    inventory:=coalesce(state->key,'{}'::jsonb);
    owned:=coalesce(state->'hoeInventory',jsonb_build_array(coalesce(state->>'hoeId','stone')));
  else raise exception 'Invalid item';end if;
  current_count:=coalesce((inventory->>item_id)::bigint,case when key='hoeCharges' and (owned ? item_id or coalesce(state->>'hoeId','stone')=item_id) then
    case when coalesce(state->>'hoeId','stone')=item_id then coalesce((state->>'hoeUses')::bigint,capacity) else capacity end else 0 end);
  next_count:=current_count+p_quantity;
  if current_count<0 or next_count>capacity then raise exception 'Item capacity exceeded';end if;
  inventory:=jsonb_set(inventory,array[item_id],to_jsonb(next_count));
  state:=state||jsonb_build_object(key,inventory);
  if key='seedInventory' then state:=state||jsonb_build_object('seeds',coalesce((inventory->>'turnip-lv1')::int,0));
  elsif key='harvestInventory' then state:=state||jsonb_build_object('turnips',coalesce((inventory->>'turnip')::int,0));
  else
    if not owned ? item_id then owned:=owned||jsonb_build_array(item_id);end if;
    state:=state||jsonb_build_object('hoeInventory',owned);
    if coalesce(state->>'hoeId','stone')=item_id then state:=state||jsonb_build_object('hoeUses',next_count);end if;
  end if;
  state:=state||jsonb_build_object('saveSource','admin','adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,'adminItem',p_item);
  insert into farm_activity_private.staff_self_grant_receipts(owner_id,request_id,item,quantity) values(me,p_request_id,p_item,p_quantity);
  delete from farm_activity_private.staff_self_grant_receipts where owner_id=me and granted_at<now()-interval '7 days';
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return jsonb_build_object('state',state,'requestId',p_request_id,'item',p_item,'quantity',p_quantity);
end $$;
revoke all on function public.farm_staff_grant_self(text,integer,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.farm_staff_grant_self(text,integer,uuid,bigint,text) to authenticated;
