create table public.farm_staff (
  player_id uuid primary key references auth.users(id) on delete cascade
);
create table public.farm_presence (
  player_id uuid primary key references auth.users(id) on delete cascade,
  x numeric not null, y numeric not null, map_owner uuid not null, seen_at timestamptz not null
);
alter table public.farm_staff enable row level security;
alter table public.farm_presence enable row level security;
revoke all on public.farm_staff, public.farm_presence from anon,authenticated;

create function public.farm_is_staff() returns boolean
language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.farm_staff where player_id=auth.uid()) $$;

create function public.farm_set_staff(target uuid, enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform public.require_farm_admin();
  if target is null or enabled is null or not exists(select 1 from public.profiles where id=target and not is_admin) then
    raise exception 'Invalid staff target';
  end if;
  if enabled then insert into public.farm_staff values(target) on conflict do nothing;
  else delete from public.farm_staff where player_id=target; end if;
  delete from public.farm_presence where player_id=target;
  perform realtime.send('{}'::jsonb,'changed','farm-leaderboard',false);
end $$;

create function public.farm_publish_presence(px numeric,py numeric, room uuid default null) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or public.farm_is_staff() or px not between 0 and 2560 or py not between 0 and 1440 then return; end if;
  insert into public.farm_presence values(auth.uid(),px,py,coalesce(room,auth.uid()),clock_timestamp())
  on conflict(player_id) do update set x=excluded.x,y=excluded.y,map_owner=excluded.map_owner,seen_at=excluded.seen_at
  where farm_presence.seen_at < clock_timestamp()-interval '600 milliseconds';
end $$;

create function public.farm_observe(target uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not public.farm_is_staff() then perform public.require_farm_admin(); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.username,'x',o.x,'y',o.y,
    'gold',case when target is not null then f.snapshot->'gold' end,
    'items',case when target is not null then f.snapshot->'harvestInventory' end,
    'seeds',case when target is not null then f.snapshot->'seedInventory' end,
    'hoes',case when target is not null then f.snapshot->'hoeCharges' end,
    'outfit',case when target is not null then c.selected end,
    'plots',case when target is not null then map.snapshot->'plots' end) order by p.username)
    from public.farm_presence o join public.profiles p on p.id=o.player_id
    join public.farms f on f.owner_id=p.id left join public.farms map on map.owner_id=o.map_owner left join public.farm_characters c on c.owner_id=p.id
    where o.seen_at>clock_timestamp()-interval '12 seconds' and not p.is_admin
    and not exists(select 1 from public.farm_staff s where s.player_id=p.id)
    and (target is null or target=p.id)), '[]'::jsonb);
end $$;

alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland)|fish-(carp|snakehead|tilapia))$');
insert into public.farm_upgrade_settings(key,price) values
 ('fish-carp',45),('fish-snakehead',70),('fish-tilapia',90) on conflict do nothing;

do $migration$
declare def text; changed text;
begin
  def:=pg_get_functiondef('public.farm_asset_leaderboard()'::regprocedure);
  changed:=replace(def,'and not p.is_admin','and not p.is_admin and not exists(select 1 from public.farm_staff s where s.player_id=p.id)');
  if def=changed then raise exception 'Missing leaderboard filter'; end if;
  execute changed;

  def:=pg_get_functiondef('public.admin_farm_dashboard(text,integer)'::regprocedure);
  changed:=replace(def,'select p.id,p.username,p.created_at,u.banned_until',
    'select p.id,p.username,p.created_at,exists(select 1 from public.farm_staff s where s.player_id=p.id) as staff,u.banned_until');
  if def=changed then raise exception 'Missing dashboard field'; end if;
  execute changed;

  def:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  changed:=replace(def,$old$perform public.require_farm_admin();$old$,$new$
  if public.farm_is_staff() then
    if not exists(select 1 from public.profiles p where p.id=target and not p.is_admin)
      or exists(select 1 from public.farm_staff s where s.player_id=target) then raise exception 'Invalid item target'; end if;
  else perform public.require_farm_admin(); end if;
  $new$);
  changed:=replace(changed,'|wing02|','|wing02|fish-carp|fish-snakehead|fish-tilapia|wooden-rod|fishing-bait|shop-coupon|');
  if def=changed then raise exception 'Missing item authorization'; end if;
  execute changed;

  def:=pg_get_functiondef('public.farm_purchase_crop_thief(text)'::regprocedure);
  changed:=replace(def,$old$if cost is null or balance<cost$old$,$new$
  if coalesce((state->>'discountUntil')::bigint,0)>extract(epoch from clock_timestamp())*1000 then cost:=ceil(cost*0.9); end if;
  if cost is null or balance<cost$new$);
  if def=changed then raise exception 'Missing thief purchase price'; end if;
  execute changed;
  def:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(def,$old$  state:=state||jsonb_build_object('saveSource',source);$old$,$new$
  state:=(state-'fishingReadyAt'-'discountUntil')||jsonb_build_object(
    'fishingReadyAt',old_state->'fishingReadyAt','discountUntil',old_state->'discountUntil');
  state:=state||jsonb_build_object('saveSource',source);
  $new$);
  if def=changed then raise exception 'Missing save guard'; end if;
  execute changed;
end $migration$;

create function public.farm_adjust_item(target uuid,item text,delta integer) returns void
language plpgsql security definer set search_path='' as $$
declare state jsonb; qty integer; item_key text:=split_part(item,':',2);
begin
  if not public.farm_is_staff() then perform public.require_farm_admin(); end if;
  if delta is null or delta=0 or abs(delta::bigint)>1000000 then raise exception 'Invalid quantity'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text,0));
  select snapshot into state from public.farms where owner_id=target for update;
  qty:=coalesce((state->(case split_part(item,':',1) when 'seed' then 'seedInventory' when 'hoe' then 'hoeCharges' else 'harvestInventory' end)->>item_key)::int,0);
  if qty+delta<0 then raise exception 'จำนวนไอเทมไม่พอ'; end if;
  perform public.admin_farm_item(target,item,qty+delta);
end $$;

create function public.farm_fishing(action text,spot_x numeric default null,spot_y numeric default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; inv jsonb; seeds jsonb; point jsonb;
  balance bigint; stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
  ready bigint; until_ms bigint; roll integer; item text; cost integer; quantity integer:=1;
begin
  if me is null then raise exception 'Sign in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  select snapshot into state from public.farms where owner_id=me for update;
  if state is null then raise exception 'Farm missing'; end if;
  inv:=coalesce(state->'harvestInventory','{}'::jsonb); seeds:=coalesce(state->'seedInventory','{}'::jsonb);
  ready:=(state->>'fishingReadyAt')::bigint; until_ms:=(state->>'discountUntil')::bigint;
  balance:=coalesce((state->>'gold')::bigint,0);

  if action='coupon' then
    if coalesce((inv->>'shop-coupon')::int,0)<1 then raise exception 'ไม่มีบัตรส่วนลด'; end if;
    if until_ms>stamp then raise exception 'ส่วนลดยังทำงานอยู่'; end if;
    inv:=jsonb_set(inv,'{shop-coupon}',to_jsonb((inv->>'shop-coupon')::int-1));
    until_ms:=stamp+1800000;
  elsif action in ('rod','bait') then
    if coalesce((state->>'houseLevel')::int,1)<2 then raise exception 'ต้องมีบ้านขั้น 2'; end if;
    item:=case when action='rod' then 'wooden-rod' else 'fishing-bait' end;
    if action='rod' and coalesce((inv->>item)::int,0)>0 then raise exception 'มีเบ็ดแล้ว'; end if;
    cost:=case when action='rod' then 1200 else 20 end;
    if until_ms>stamp then cost:=ceil(cost*0.9); end if;
    if balance<cost then raise exception 'เหรียญไม่พอ'; end if;
    balance:=balance-cost;
    inv:=jsonb_set(inv,array[item],to_jsonb(coalesce((inv->>item)::int,0)+1));
  elsif action in ('cast','reel') then
    point:=state->'player';
    if spot_x is null or spot_y is null or point is null or point->>'x' is null or point->>'y' is null
      or abs((point->>'x')::numeric-spot_x)>48 or abs((point->>'y')::numeric-spot_y)>48
      or ((spot_x-1184)/225)^2+((spot_y-592)/180)^2 not between 0.54 and 1.10
    then raise exception 'ต้องอยู่ใกล้ขอบบ่อตกปลา'; end if;
    if coalesce((state->>'houseLevel')::int,1)<2 or coalesce((inv->>'wooden-rod')::int,0)<1 then raise exception 'ต้องมีบ้านขั้น 2 และเบ็ดไม้'; end if;
    if action='cast' then
      if ready is not null then raise exception 'มีเบ็ดที่เหวี่ยงไว้แล้ว'; end if;
      if coalesce((inv->>'fishing-bait')::int,0)<1 then raise exception 'เหยื่อตกปลาหมด'; end if;
      inv:=jsonb_set(inv,'{fishing-bait}',to_jsonb((inv->>'fishing-bait')::int-1));ready:=stamp+10000;
    else
      if ready is null or ready>stamp then raise exception 'ยังตกปลาไม่เสร็จ'; end if;
      ready:=null;roll:=floor(random()*1000);
      item:=case when roll<210 then 'fish-carp' when roll<420 then 'fish-snakehead'
        when roll<630 then 'fish-tilapia' when roll<730 then 'potato-lv'||(1+floor(random()*5))::int
        when roll<815 then 'carrot-lv'||(1+floor(random()*5))::int when roll<895 then 'chicken-feed'
        when roll<935 then 'tomato-lv1' when roll<970 then 'pig-feed'
        when roll<999 then 'cow-feed' else 'shop-coupon' end;
      if item like '%-lv%' then seeds:=jsonb_set(seeds,array[item],to_jsonb(coalesce((seeds->>item)::int,0)+quantity));
      else inv:=jsonb_set(inv,array[item],to_jsonb(coalesce((inv->>item)::int,0)+quantity)); end if;
    end if;
  else raise exception 'Invalid fishing action'; end if;
  state:=state||jsonb_build_object('harvestInventory',inv,'seedInventory',seeds,'gold',balance,
    'fishingReadyAt',ready,'discountUntil',until_ms,'saveSource','fishing',
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1);
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return jsonb_build_object('state',state,'reward',case when action='reel' then item end,'waitMs',greatest(0,ready-stamp));
end $$;

revoke all on function public.farm_is_staff(),public.farm_set_staff(uuid,boolean),
  public.farm_publish_presence(numeric,numeric,uuid),public.farm_observe(uuid),
  public.farm_adjust_item(uuid,text,integer),public.farm_fishing(text,numeric,numeric) from public,anon;
grant execute on function public.farm_is_staff(),public.farm_set_staff(uuid,boolean),
  public.farm_publish_presence(numeric,numeric,uuid),public.farm_observe(uuid),
  public.farm_adjust_item(uuid,text,integer),public.farm_fishing(text,numeric,numeric) to authenticated;
