-- Fashion Gacha: earned in-game gold only. No player row changes at migration time.
-- Price starts UNSET; an actual dashboard administrator may configure it.
-- Sale state starts CLOSED and is independently managed by the admin.
alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland|moonfox|mushroom|starlight|catroyal)|fish-(carp|snakehead|tilapia)|wooden-rod|fishing-bait|fashion-gacha)$');
-- Preserve existing price permissions; only admins may insert the new key.
create policy upgrade_fashion_gacha_admin_insert on public.farm_upgrade_settings
  for insert to authenticated with check (
    key='fashion-gacha' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin)
  );
insert into public.item_sale_settings(item_id,enabled) values ('gear:fashion-gacha',false)
  on conflict(item_id) do update set enabled=false;

-- Catalog is fixed: 10 common, 5 rare, 3 epic, 2 legendary; tier weights
-- 60/28/10/2 renormalize across tiers with at least one unowned item.
create function farm_activity_private.fashion_gacha_catalog()
returns table(item text,rarity text,tier_weight integer)
language sql immutable set search_path='' as $$
 values
    ('farm-fashion-straw-hat','common',60),
    ('farm-fashion-leaf-cap','common',60),
    ('farm-fashion-berry-beret','common',60),
    ('farm-fashion-flower-crown','common',60),
    ('farm-fashion-mushroom-cap','common',60),
    ('farm-fashion-moon-clip','rare',28),
    ('farm-fashion-fox-ears','rare',28),
    ('farm-fashion-frost-crown','epic',10),
    ('farm-fashion-woven-basket','common',60),
    ('farm-fashion-blue-scarf','common',60),
    ('farm-fashion-sprout-pack','common',60),
    ('farm-fashion-butterfly-cape','rare',28),
    ('farm-fashion-ladybug-shell','rare',28),
    ('farm-fashion-sun-wings','legendary',2),
    ('farm-fashion-clover-charm','common',60),
    ('farm-fashion-tiny-lantern','common',60),
    ('farm-fashion-rain-cloud','rare',28),
    ('farm-fashion-crystal-orbit','epic',10),
    ('farm-fashion-comet-trail','epic',10),
    ('farm-fashion-galaxy-halo','legendary',2)
$$;
revoke all on function farm_activity_private.fashion_gacha_catalog() from public,anon,authenticated;

create table farm_activity_private.fashion_gacha_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  reset_token text,
  item text not null,
  rarity text not null check (rarity in ('common','rare','epic','legendary')),
  cost bigint not null check (cost>0 and cost<=2147483647),
  drawn_at timestamptz not null default now(),
  primary key(owner_id,request_id)
);
alter table farm_activity_private.fashion_gacha_receipts enable row level security;
revoke all on farm_activity_private.fashion_gacha_receipts from public,anon,authenticated;

-- Strip all incoming catalog keys. Restore server-confirmed ownership only.
-- Never trust a proposed quantity, and never remove an item from an old client.
create function farm_activity_private.guard_fashion_inventory(incoming jsonb,prior jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select coalesce((select jsonb_object_agg(key,value) from jsonb_each(
    case when jsonb_typeof(incoming)='object' then incoming else '{}'::jsonb end)
    where key not like 'farm-fashion-%'),'{}'::jsonb) ||
  coalesce((select jsonb_object_agg(c.item,to_jsonb(1))
    from farm_activity_private.fashion_gacha_catalog() c
    where case when jsonb_typeof(prior->c.item)='number'
      then (prior->>c.item)::numeric>0 else false end),'{}'::jsonb)
$$;
revoke all on function farm_activity_private.guard_fashion_inventory(jsonb,jsonb) from public,anon,authenticated;

create function public.farm_draw_fashion(p_request_id uuid,p_revision bigint,p_unit_price bigint,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; inv jsonb; balance bigint;
  receipt farm_activity_private.fashion_gacha_receipts%rowtype;
  picked_tier text; picked_item text; eligible text[]; roll double precision;
  cost bigint; sale_enabled boolean; point jsonb; px numeric; py numeric;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_request_id is null or p_revision is null or p_revision<0 or p_unit_price is null or p_unit_price<=0 or p_unit_price>2147483647 then raise exception 'Invalid draw request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  if exists(select 1 from farm_activity_private.staff_walkers w where w.staff_id=me and w.expires_at>now())
    or exists(select 1 from public.coop_members m where m.member_id=me and m.owner_id<>me and m.seen_at>now()-interval '30 seconds')
    then raise exception 'Return to own farm first'; end if;
  select f.snapshot into state from public.farms f where f.owner_id=me for update;
  if state is null then raise exception 'Farm missing'; end if;
  if state->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.'; end if;
  select * into receipt from farm_activity_private.fashion_gacha_receipts r where r.owner_id=me and r.request_id=p_request_id;
  if found then
    if receipt.reset_token is distinct from p_reset_token or receipt.cost is distinct from p_unit_price then raise exception 'Draw request mismatch'; end if;
    return jsonb_build_object('state',state,'item',receipt.item,'rarity',receipt.rarity,'cost',receipt.cost,'replayed',true);
  end if;
  if coalesce((state->>'adminRevision')::bigint,0) is distinct from p_revision then raise exception 'Admin update pending'; end if;
  -- The existing player position is flushed before initiating a draw. Match
  -- the client's exact rounded proximity to crate bounds (not an anti-cheat
  -- claim: ordinary movement is client-authoritative elsewhere in the game).
  point:=state->'player';
  if jsonb_typeof(point->'x') is distinct from 'number' or jsonb_typeof(point->'y') is distinct from 'number'
    then raise exception 'เดินไปใกล้กล่องแฟชั่นก่อน'; end if;
  px:=round((point->>'x')::numeric); py:=round((point->>'y')::numeric);
  if greatest(722-px,0,px-766)^2+greatest(257-py,0,py-284)^2>2304
    then raise exception 'เดินไปใกล้กล่องแฟชั่นก่อน'; end if;

  -- Lock both settings against concurrent administrator edits. Replays are
  -- handled above, so a price/sale change never double-debits a lost response.
  select price into cost from public.farm_upgrade_settings where key='fashion-gacha' for share;
  select enabled into sale_enabled from public.item_sale_settings where item_id='gear:fashion-gacha' for share;
  if cost is null or cost<=0 then raise exception 'ยังไม่เปิดใช้งานกาชาแฟชั่น'; end if;
  if sale_enabled is distinct from true and not exists(
    select 1 from public.profiles p where p.id=me and p.is_admin)
    then raise exception 'ยังไม่เปิดใช้งานกาชาแฟชั่น'; end if;
  if cost<>p_unit_price then raise exception 'ราคาเปลี่ยนแปลง กรุณาเปิดใหม่'; end if;
  inv:=case when jsonb_typeof(state->'harvestInventory')='object' then state->'harvestInventory'
    else jsonb_build_object('turnip',coalesce((state->>'turnips')::bigint,0)) end;
  inv:=farm_activity_private.guard_fashion_inventory(inv,inv);
  if not exists(select 1 from farm_activity_private.fashion_gacha_catalog() c where not inv ? c.item)
    then raise exception 'สะสมแฟชั่นครบแล้ว'; end if;
  balance:=coalesce((state->>'gold')::bigint,0);
  if balance<cost then raise exception 'เงินไม่เพียงพอ'; end if;

  -- Draw a tier first, then an eligible item uniformly. No duplicates.
  with tiers as (select c.rarity,max(c.tier_weight) weight from farm_activity_private.fashion_gacha_catalog() c
    where not inv ? c.item group by c.rarity)
  select random()*sum(weight) into roll from tiers;
  with tiers as (select c.rarity,max(c.tier_weight) weight from farm_activity_private.fashion_gacha_catalog() c
    where not inv ? c.item group by c.rarity),
    cumulative as (select rarity,sum(weight) over(order by rarity) threshold from tiers)
  select rarity into picked_tier from cumulative where threshold>roll order by threshold limit 1;
  select array_agg(c.item order by c.item) into eligible from farm_activity_private.fashion_gacha_catalog() c
    where c.rarity=picked_tier and not inv ? c.item;
  picked_item:=eligible[1+floor(random()*cardinality(eligible))::int];
  if picked_item is null then raise exception 'Fashion draw failed'; end if;

  inv:=jsonb_set(inv,array[picked_item],'1'::jsonb);
  state:=state||jsonb_build_object('harvestInventory',inv,'gold',balance-cost,
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,'saveSource','fashion-gacha');
  insert into farm_activity_private.fashion_gacha_receipts(owner_id,request_id,reset_token,item,rarity,cost)
    values(me,p_request_id,p_reset_token,picked_item,picked_tier,cost);
  -- Reset tokens isolate old requests; normally at most 20 receipts per farm.
  -- Bound exceptional manual staff removal/re-acquisition sequences to 128.
  delete from farm_activity_private.fashion_gacha_receipts r where r.owner_id=me and r.reset_token is distinct from p_reset_token;
  delete from farm_activity_private.fashion_gacha_receipts r where r.owner_id=me and r.request_id in (
    select request_id from farm_activity_private.fashion_gacha_receipts where owner_id=me
    order by drawn_at desc,request_id desc offset 128);
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return jsonb_build_object('state',state,'item',picked_item,'rarity',picked_tier,'cost',cost,'replayed',false);
end $$;
revoke all on function public.farm_draw_fashion(uuid,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.farm_draw_fashion(uuid,bigint,bigint,text) to authenticated;

-- Preserve the existing save revision/reset/quota/entitlement guards, ensure
-- gacha items cannot be forged via ordinary saves, and preserve old-client
-- cosmetics when their older UI doesn't understand a selected new catalog ID.
do $migration$
declare original text; changed text; patched text;
begin
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,$old$state:=state||jsonb_build_object('saveSource',source);$old$,
    $new$if source='fashion-gacha' then raise exception 'Invalid save source'; end if;
  state:=jsonb_set(state,'{harvestInventory}',farm_activity_private.guard_fashion_inventory(state->'harvestInventory',old_state->'harvestInventory'));
  if state->>'fashionCatalogVersion' is distinct from '1' and state->>'equippedWing' is null
    and exists(select 1 from farm_activity_private.fashion_gacha_catalog() c where c.item=old_state->>'equippedWing')
    and coalesce((state->'harvestInventory'->>(old_state->>'equippedWing'))::int,0)>0 then
    state:=state||jsonb_build_object('equippedWing',old_state->'equippedWing','wingEquipped',false);
  end if;
  if (state->>'equippedWing') like 'farm-fashion-%' then
    if not exists(select 1 from farm_activity_private.fashion_gacha_catalog() c
      where c.item=state->>'equippedWing' and coalesce((state->'harvestInventory'->>c.item)::int,0)>0) then
      state:=state||jsonb_build_object('equippedWing',null,'wingEquipped',false);
    else state:=state||jsonb_build_object('wingEquipped',false); end if;
  end if;
  state:=state-'fashionCatalogVersion';
  state:=state||jsonb_build_object('saveSource',source);$new$);
  if changed=original then raise exception 'Missing fashion save guard marker'; end if;
  execute changed;

  -- Allow explicitly authorized existing staff/admin controls to manage the
  -- same exact catalog. Limit collectible entitlements to zero or one.
  original:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  changed:=replace(original,'|star-halo|','|star-halo|farm-fashion-straw-hat|farm-fashion-leaf-cap|farm-fashion-berry-beret|farm-fashion-flower-crown|farm-fashion-mushroom-cap|farm-fashion-moon-clip|farm-fashion-fox-ears|farm-fashion-frost-crown|farm-fashion-woven-basket|farm-fashion-blue-scarf|farm-fashion-sprout-pack|farm-fashion-butterfly-cape|farm-fashion-ladybug-shell|farm-fashion-sun-wings|farm-fashion-clover-charm|farm-fashion-tiny-lantern|farm-fashion-rain-cloud|farm-fashion-crystal-orbit|farm-fashion-comet-trail|farm-fashion-galaxy-halo|');
  if changed=original then raise exception 'Missing admin cosmetic marker'; end if;
  patched:=replace(changed,$old$id:=split_part(item,':',2);$old$,
    $new$id:=split_part(item,':',2);
    if id like 'farm-fashion-%' and quantity>1 then raise exception 'Fashion item capacity exceeded'; end if;$new$);
  if patched=changed then raise exception 'Missing admin cosmetic capacity marker';end if;
  execute patched;

  original:=pg_get_functiondef('public.farm_staff_grant_self(text,integer,uuid,bigint,text)'::regprocedure);
  changed:=replace(original,'|star-halo|','|star-halo|farm-fashion-straw-hat|farm-fashion-leaf-cap|farm-fashion-berry-beret|farm-fashion-flower-crown|farm-fashion-mushroom-cap|farm-fashion-moon-clip|farm-fashion-fox-ears|farm-fashion-frost-crown|farm-fashion-woven-basket|farm-fashion-blue-scarf|farm-fashion-sprout-pack|farm-fashion-butterfly-cape|farm-fashion-ladybug-shell|farm-fashion-sun-wings|farm-fashion-clover-charm|farm-fashion-tiny-lantern|farm-fashion-rain-cloud|farm-fashion-crystal-orbit|farm-fashion-comet-trail|farm-fashion-galaxy-halo|');
  if changed=original then raise exception 'Missing staff cosmetic marker'; end if;
  patched:=replace(changed,$old$next_count:=current_count+p_quantity;$old$,
    $new$if item_id like 'farm-fashion-%' then capacity:=1; end if;
  next_count:=current_count+p_quantity;$new$);
  if patched=changed then raise exception 'Missing staff cosmetic capacity marker';end if;
  execute patched;

  original:=pg_get_functiondef('farm_activity_private.walk_appearance(text,jsonb)'::regprocedure);
  changed:=replace(original,$old$'sakura-wings','star-halo')$old$,$new$'sakura-wings','star-halo','farm-fashion-straw-hat','farm-fashion-leaf-cap','farm-fashion-berry-beret','farm-fashion-flower-crown','farm-fashion-mushroom-cap','farm-fashion-moon-clip','farm-fashion-fox-ears','farm-fashion-frost-crown','farm-fashion-woven-basket','farm-fashion-blue-scarf','farm-fashion-sprout-pack','farm-fashion-butterfly-cape','farm-fashion-ladybug-shell','farm-fashion-sun-wings','farm-fashion-clover-charm','farm-fashion-tiny-lantern','farm-fashion-rain-cloud','farm-fashion-crystal-orbit','farm-fashion-comet-trail','farm-fashion-galaxy-halo')$new$);
  if changed=original then raise exception 'Missing staff walk appearance marker';end if;
  execute changed;
end $migration$;
