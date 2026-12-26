-- Atomic, authenticated purchases. No existing farm records are rewritten.
create table farm_activity_private.bulk_shop_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  item text not null,
  quantity integer not null,
  unit_price bigint not null,
  purchased_at timestamptz not null default now(),
  primary key(owner_id,request_id)
);
alter table farm_activity_private.bulk_shop_receipts enable row level security;
revoke all on farm_activity_private.bulk_shop_receipts from public,anon,authenticated;

create function public.farm_buy_bulk(p_item text,p_quantity integer,p_unit_price bigint,
  p_request_id uuid,p_revision bigint,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; inventory jsonb; inventory_key text; sale_key text;
  receipt farm_activity_private.bulk_shop_receipts%rowtype; cost bigint; total bigint; balance bigint;
  stamp bigint;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_request_id is null or p_quantity is null or p_quantity not between 1 and 999
    or p_item is null or p_unit_price is null or p_unit_price<0 then
    raise exception 'Invalid bulk purchase'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  select f.snapshot into state from public.farms f where f.owner_id=me for update;
  if state is null then raise exception 'Farm missing'; end if;
  if state->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.'; end if;

  select * into receipt from farm_activity_private.bulk_shop_receipts r where r.owner_id=me and r.request_id=p_request_id;
  if found then
    if (receipt.item,receipt.quantity,receipt.unit_price) is distinct from (p_item,p_quantity,p_unit_price)
      then raise exception 'Purchase request mismatch'; end if;
    return state; -- same request never debits twice, even with stale revision
  end if;
  if coalesce((state->>'adminRevision')::bigint,0) is distinct from p_revision then raise exception 'Admin update pending'; end if;

  if p_item='fishing-bait' then
    if coalesce((state->>'houseLevel')::int,1)<2 then raise exception 'ต้องมีบ้านขั้น 2'; end if;
    sale_key:='gear:'||p_item;
    inventory_key:='harvestInventory';
    inventory:=case when jsonb_typeof(state->inventory_key)='object' then state->inventory_key else jsonb_build_object('turnip',coalesce((state->>'turnips')::bigint,0)) end;
    select price into cost from public.farm_upgrade_settings where key=p_item;
  elsif p_item ~ '^(turnip|carrot|potato|tomato|pumpkin)-lv[1-5]$' then
    sale_key:='seed:'||p_item;
    inventory_key:='seedInventory';
    inventory:=case when jsonb_typeof(state->inventory_key)='object' then state->inventory_key else jsonb_build_object('turnip-lv1',coalesce((state->>'seeds')::bigint,0)) end;
    select s.seed_price into cost from public.crop_level_settings s
      where s.crop_id=split_part(p_item,'-lv',1) and s.level=right(p_item,1)::int;
  else raise exception 'Invalid shop item'; end if;

  if exists(select 1 from public.item_sale_settings where item_id=sale_key and not enabled)
    then raise exception 'สินค้านี้ปิดขาย'; end if;
  if cost is null then raise exception 'ยังไม่ได้ตั้งราคาสินค้า'; end if;
  stamp:=floor(extract(epoch from clock_timestamp())*1000);
  if coalesce((state->>'discountUntil')::bigint,0)>stamp then cost:=ceil(cost*0.9); end if;
  if cost<>p_unit_price then raise exception 'ราคาสินค้าเปลี่ยน กรุณาเลือกใหม่'; end if;
  total:=cost*p_quantity;
  balance:=coalesce((state->>'gold')::bigint,0);
  if balance<total then raise exception 'เหรียญไม่พอ'; end if;
  if coalesce((inventory->>p_item)::bigint,0)+p_quantity>2147483647 then raise exception 'กระเป๋าเต็ม'; end if;
  inventory:=jsonb_set(inventory,array[p_item],to_jsonb(coalesce((inventory->>p_item)::bigint,0)+p_quantity));
  state:=state||jsonb_build_object(inventory_key,inventory,'gold',balance-total,
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,
    'bulkPurchaseRevision',coalesce((state->>'bulkPurchaseRevision')::bigint,0)+1,
    'saveSource','bulk-purchase');
  if inventory_key='seedInventory' then state:=state||jsonb_build_object('seeds',coalesce((inventory->>'turnip-lv1')::bigint,0)); end if;
  insert into farm_activity_private.bulk_shop_receipts(owner_id,request_id,item,quantity,unit_price)
    values(me,p_request_id,p_item,p_quantity,p_unit_price);
  -- A bounded replay window, with stale revision still preventing repeat debit
  -- if a very old request is somehow retried after receipt cleanup.
  delete from farm_activity_private.bulk_shop_receipts where owner_id=me and purchased_at<now()-interval '7 days';
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return state;
end $$;
revoke all on function public.farm_buy_bulk(text,integer,bigint,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.farm_buy_bulk(text,integer,bigint,uuid,bigint,text) to authenticated;

-- Preserve the server-owned marker on regular saves (including coop saves).
do $migration$
declare original text; changed text;
begin
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,$old$state:=state||jsonb_build_object('saveSource',source);$old$,
    $new$if source='bulk-purchase' then raise exception 'Invalid save source'; end if;
  state:=state-'bulkPurchaseRevision';
  if old_state ? 'bulkPurchaseRevision' then state:=state||jsonb_build_object('bulkPurchaseRevision',old_state->'bulkPurchaseRevision'); end if;
  state:=state||jsonb_build_object('saveSource',source);$new$);
  if changed=original then raise exception 'Missing server source guard'; end if;
  execute changed;
end $migration$;
