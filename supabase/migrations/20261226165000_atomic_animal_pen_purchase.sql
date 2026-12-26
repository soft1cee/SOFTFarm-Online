-- Pen entitlements are server-owned. The migration does not update existing farm rows.
-- Keep the legacy all-zones field compatible with historical chicken-only saves.
create function farm_activity_private.pen_flags(value jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'chicken',coalesce(value->'animalZonesUnlocked'->>'chicken',value->>'animalZoneUnlocked','false')='true',
    'pig',coalesce(value->'animalZonesUnlocked'->>'pig','false')='true',
    'cow',coalesce(value->'animalZonesUnlocked'->>'cow','false')='true')
$$;
revoke all on function farm_activity_private.pen_flags(jsonb) from public,anon,authenticated;

create function public.farm_purchase_animal_pen(p_kind text,p_revision bigint,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; flags jsonb; price bigint; required_level int; balance bigint;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501'; end if;
  case p_kind
    when 'chicken' then price:=5000; required_level:=2;
    when 'pig' then price:=20000; required_level:=2;
    when 'cow' then price:=50000; required_level:=3;
    else raise exception 'Invalid animal pen';
  end case;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
  select f.snapshot into state from public.farms f where f.owner_id=me for update;
  if state is null then raise exception 'Farm missing'; end if;
  if state->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.'; end if;
  flags:=farm_activity_private.pen_flags(state);

  -- A retry (including a lost response or double-click) pays nothing a second time.
  if flags->>p_kind='true' then return state; end if;
  if coalesce((state->>'adminRevision')::bigint,0) is distinct from p_revision then raise exception 'Admin update pending'; end if;
  if coalesce((state->>'houseLevel')::int,1)<required_level then
    raise exception 'ต้องอัปเกรดบ้านเป็นขั้น % ก่อนปลดล็อกคอก',required_level;
  end if;
  if exists(select 1 from public.item_sale_settings where item_id='animal:'||p_kind and not enabled)
    then raise exception 'คอกชนิดนี้ปิดขายชั่วคราว'; end if;
  balance:=coalesce((state->>'gold')::bigint,0);
  if balance<price then raise exception 'เหรียญไม่พอ'; end if;

  flags:=jsonb_set(flags,array[p_kind],'true'::jsonb);
  state:=(state-'adminItem')||jsonb_build_object(
    'gold',balance-price,
    'animalZonesUnlocked',flags,'animalZoneUnlocked',true,
    'animalPenPurchasedAt',(case when jsonb_typeof(state->'animalPenPurchasedAt')='object' then state->'animalPenPurchasedAt' else '{}'::jsonb end)||jsonb_build_object(p_kind,clock_timestamp()),
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,
    'saveSource','admin-pen'
  );
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return state;
end $$;
revoke all on function public.farm_purchase_animal_pen(text,bigint,text) from public,anon,authenticated;
grant execute on function public.farm_purchase_animal_pen(text,bigint,text) to authenticated;

-- Retain every current save validation and authority check. Compare the exact
-- server-owned pen entitlements before the existing UPSERT; never charge or
-- restore an entitlement from an untrusted client snapshot.
do $migration$
declare original text; changed text;
begin
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,
    $old$  state:=state||jsonb_build_object('saveSource',source);$old$,
    $new$  if farm_activity_private.pen_flags(state) is distinct from farm_activity_private.pen_flags(old_state)
    then raise exception 'Pen state changed. Refresh game.'; end if;
  -- Canonicalize the old entitlement and legacy aggregate on valid future saves.
  state:=state||jsonb_build_object('animalZonesUnlocked',farm_activity_private.pen_flags(old_state),
    'animalZoneUnlocked',farm_activity_private.pen_flags(old_state) @> '{"chicken":true}'::jsonb
      or farm_activity_private.pen_flags(old_state) @> '{"pig":true}'::jsonb
      or farm_activity_private.pen_flags(old_state) @> '{"cow":true}'::jsonb);
  if source='admin-pen' then raise exception 'Invalid save source'; end if;
  -- Preserve purchase timestamps server-side; old saves have no timestamps and
  -- are not assigned invented ones. Client-provided timestamps are discarded.
  state:=state-'animalPenPurchasedAt';
  if old_state ? 'animalPenPurchasedAt' then
    state:=state||jsonb_build_object('animalPenPurchasedAt',old_state->'animalPenPurchasedAt');
  end if;
  state:=state||jsonb_build_object('saveSource',source);$new$);
  if changed=original then raise exception 'Missing save guard anchor'; end if;
  execute changed;
end $migration$;

-- The game has used save_game_farm() for all farm writes since the authoritative
-- Co-op migration; prevent bypassing its new guard through direct REST writes.
-- Reads (including friends and Realtime) and SECURITY DEFINER RPCs remain intact.
revoke insert,update,delete on public.farms from public,anon,authenticated;
