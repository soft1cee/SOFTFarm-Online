-- Extend the house progression without changing old price/sale settings or any
-- player row. New levels default unpriced and closed, even for Admin until priced.
alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-([2-9]|10)|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland|moonfox|mushroom|starlight|catroyal)|fish-(carp|snakehead|tilapia)|wooden-rod|fishing-bait|fashion-gacha)$');
create policy upgrade_house_admin_insert on public.farm_upgrade_settings
  for insert to authenticated with check (
    key in ('house-6','house-7','house-8','house-9','house-10')
    and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin)
  );
insert into public.item_sale_settings(item_id,enabled)
  select 'house:house-'||level,false from generate_series(6,10) level
  on conflict(item_id) do nothing;

create function public.farm_purchase_house(p_level integer,p_unit_price bigint,p_revision bigint,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; lvl integer; cost bigint; balance bigint; sales boolean;
  preview_admin boolean;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501';end if;
  if p_level is null or p_level not between 2 and 10 or p_unit_price is null or p_unit_price<0 or p_unit_price>2147483647 or p_revision is null
    then raise exception 'Invalid house upgrade';end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  if exists(select 1 from farm_activity_private.staff_walkers w where w.staff_id=me and w.expires_at>now())
    or exists(select 1 from public.coop_members m where m.member_id=me and m.owner_id<>me and m.seen_at>now()-interval '30 seconds')
    then raise exception 'Return to own farm first';end if;
  select f.snapshot into state from public.farms f where f.owner_id=me for update;
  if state is null then raise exception 'Farm missing';end if;
  if state->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.';end if;
  if coalesce((state->>'adminRevision')::bigint,0) is distinct from p_revision then raise exception 'Admin update pending';end if;
  lvl:=coalesce((state->>'houseLevel')::integer,1);
  -- A repeat/lost reply can never buy a second level. Old clients use their
  -- original RPC, which remains capped at level 5.
  if lvl>=10 then raise exception 'Maximum house level';end if;
  if p_level<>lvl+1 then raise exception 'House level changed. Reload required.';end if;
  select price into cost from public.farm_upgrade_settings where key='house-'||p_level for share;
  select enabled into sales from public.item_sale_settings where item_id='house:house-'||p_level for share;
  preview_admin:=coalesce(public.farm_is_staff(),false) or exists(select 1 from public.profiles p where p.id=me and p.is_admin);
  if cost is null or cost<0 or (p_level>=6 and cost<=0) then raise exception 'ยังไม่ได้กำหนดราคาบ้าน';end if;
  if not preview_admin and (sales is false or (p_level>=6 and sales is distinct from true))
    then raise exception 'บ้านระดับนี้ยังไม่เปิดขาย';end if;
  if cost<>p_unit_price then raise exception 'ราคาบ้านเปลี่ยนแปลง กรุณาเปิดใหม่';end if;
  balance:=coalesce((state->>'gold')::bigint,0);
  if balance<cost then raise exception 'Not enough gold';end if;
  state:=state||jsonb_build_object('houseLevel',p_level,'gold',balance-cost,
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,'saveSource','house-upgrade');
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return state;
end $$;
revoke all on function public.farm_purchase_house(integer,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.farm_purchase_house(integer,bigint,bigint,text) to authenticated;

do $migration$
declare original text; changed text;
begin
  -- Keep the legacy level cap and existing 1-5 behavior; apply the same
  -- administrator-controlled sale gate to cached clients.
  original:=pg_get_functiondef('public.farm_purchase_upgrade(text)'::regprocedure);
  changed:=replace(original,$old$select price into cost from public.farm_upgrade_settings where key='house-'||(lvl+1);$old$,
    $new$if exists(select 1 from public.item_sale_settings where item_id='house:house-'||(lvl+1) and enabled=false)
      and not coalesce(public.farm_is_staff(),false) and not exists(select 1 from public.profiles p where p.id=me and p.is_admin)
      then raise exception 'บ้านระดับนี้ยังไม่เปิดขาย';end if;
   select price into cost from public.farm_upgrade_settings where key='house-'||(lvl+1) for share;$new$);
  if changed=original then raise exception 'Missing legacy house upgrade marker';end if;
  execute changed;

  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,$old$state:=state||jsonb_build_object('saveSource',source);$old$,
    $new$if source='house-upgrade' then raise exception 'Invalid save source';end if;
  state:=state||jsonb_build_object('saveSource',source);$new$);
  if changed=original then raise exception 'Missing house save guard marker';end if;
  execute changed;

  original:=pg_get_functiondef('public.farm_asset_leaderboard()'::regprocedure);
  changed:=replace(replace(original,'generate_series(2,5)','generate_series(2,10)'),'''^[1-5]$''','''^([1-9]|10)$''');
  if changed=original or strpos(changed,'generate_series(2,10)')=0 or strpos(changed,'^([1-9]|10)$')=0
    then raise exception 'Missing leaderboard house level marker';end if;
  execute changed;
end $migration$;
