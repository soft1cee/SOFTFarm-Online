-- A ten minute shower starting at :15. Count only time actually spent in rain.
create function public.farm_growth_clock(ms numeric) returns numeric
language sql immutable strict parallel safe set search_path='' as $$
  select ms + (floor(ms/3600000)*600000 + least(600000,greatest(0,mod(ms,3600000)-900000)))/2
$$;

do $migration$
declare original text; revised text;
begin
  original:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  revised:=replace(original,$a$stamp-(plot->>'wateredAt')::bigint$a$,
    $a$public.farm_growth_clock(stamp)-public.farm_growth_clock((plot->>'wateredAt')::bigint)$a$);
  if revised=original then raise exception 'Unexpected crop clock'; end if;
  execute revised;

  original:=pg_get_functiondef('public.farm_asset_leaderboard()'::regprocedure);
  revised:=replace(original,$a$(plot->>'wateredAt')::numeric + round$a$,
    $a$public.farm_growth_clock((plot->>'wateredAt')::numeric) + round$a$);
  if revised=original then raise exception 'Unexpected leaderboard start'; end if;
  original:=revised;
  revised:=replace(original,'> extract(epoch from now())*1000','> public.farm_growth_clock(extract(epoch from now())*1000)');
  if revised=original then raise exception 'Unexpected leaderboard end'; end if;
  execute revised;
end $migration$;

-- Settle elapsed auto casts under the existing player lock in one inventory update.
CREATE OR REPLACE FUNCTION public.farm_fishing(action text, spot_x numeric DEFAULT NULL::numeric, spot_y numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid(); state jsonb; inv jsonb; seeds jsonb; point jsonb;
  balance bigint; stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
  ready bigint; until_ms bigint; roll integer; item text; cost integer; quantity integer:=1; caught integer:=0;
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
    if exists(select 1 from public.item_sale_settings where item_id='gear:'||item and not enabled) then
      raise exception 'สินค้านี้ปิดขาย';
    end if;
    select price into cost from public.farm_upgrade_settings where key=item;
    if cost is null then raise exception 'ยังไม่ได้ตั้งราคาสินค้า'; end if;
    if until_ms>stamp then cost:=ceil(cost*0.9); end if;
    if balance<cost then raise exception 'เหรียญไม่พอ'; end if;
    balance:=balance-cost;
    inv:=jsonb_set(inv,array[item],to_jsonb(coalesce((inv->>item)::int,0)+1));
  elsif action in ('cast','reel','auto') then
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
      loop
      caught:=caught+1;
      roll:=floor(random()*1000);
      item:=case when roll=209 then 'wing01' when roll<210 then 'fish-carp' when roll<420 then 'fish-snakehead'
        when roll<630 then 'fish-tilapia' when roll<730 then 'potato-lv'||(1+floor(random()*5))::int
        when roll<815 then 'carrot-lv'||(1+floor(random()*5))::int when roll<895 then 'chicken-feed'
        when roll<935 then 'turnip-lv'||(1+floor(random()*5))::int when roll<970 then 'pig-feed'
        when roll<999 then 'cow-feed' else 'shop-coupon' end;
      if item like '%-lv%' then seeds:=jsonb_set(seeds,array[item],to_jsonb(coalesce((seeds->>item)::int,0)+quantity));
      else inv:=jsonb_set(inv,array[item],to_jsonb(coalesce((inv->>item)::int,0)+quantity)); end if;
      if action='reel' or coalesce((inv->>'fishing-bait')::int,0)<1 then
        ready:=null;
        exit;
      end if;
      inv:=jsonb_set(inv,'{fishing-bait}',to_jsonb((inv->>'fishing-bait')::int-1));
      ready:=ready+10000;
      exit when ready>stamp or caught>=500;
      end loop;
    end if;
  else raise exception 'Invalid fishing action'; end if;
  state:=state||jsonb_build_object('harvestInventory',inv,'seedInventory',seeds,'gold',balance,
    'fishingReadyAt',ready,'discountUntil',until_ms,'saveSource','fishing',
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1);
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return jsonb_build_object('state',state,'reward',case when action in ('reel','auto') then item end,'waitMs',greatest(0,ready-stamp));
end $function$
;
