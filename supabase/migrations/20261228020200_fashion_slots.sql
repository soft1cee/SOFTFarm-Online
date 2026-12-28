-- Add compatible three-slot fashion equipment without touching existing farm rows.
-- Keep the exact existing inventory authority and save/revision/reset guards.
-- Expand to 50 cosmetics; unchanged tier weights and no change to price/sale.
create or replace function farm_activity_private.fashion_gacha_catalog()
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
    ('farm-fashion-galaxy-halo','legendary',2),
    ('farm-fashion-acorn-hood','common',60),
    ('farm-fashion-sunflower-band','common',60),
    ('farm-fashion-lavender-crown','common',60),
    ('farm-fashion-beekeeper-cap','common',60),
    ('farm-fashion-rabbit-ears','common',60),
    ('farm-fashion-snow-fox-ears','rare',28),
    ('farm-fashion-rose-tiara','rare',28),
    ('farm-fashion-twilight-tiara','epic',10),
    ('farm-fashion-blossom-antenna','epic',10),
    ('farm-fashion-aurora-crown','legendary',2),
    ('farm-fashion-maple-fan','common',60),
    ('farm-fashion-bamboo-fan','common',60),
    ('farm-fashion-feather-pennants','common',60),
    ('farm-fashion-petal-fins','common',60),
    ('farm-fashion-windmill-pennant','common',60),
    ('farm-fashion-dragonfly-wings','rare',28),
    ('farm-fashion-coral-fins','rare',28),
    ('farm-fashion-peacock-fan','rare',28),
    ('farm-fashion-moon-moth-wings','epic',10),
    ('farm-fashion-phoenix-wings','legendary',2),
    ('farm-fashion-floating-bee','common',60),
    ('farm-fashion-mini-duck','common',60),
    ('farm-fashion-bubble-charm','common',60),
    ('farm-fashion-autumn-leaves','common',60),
    ('farm-fashion-daisy-charm','common',60),
    ('farm-fashion-koi-wisp','rare',28),
    ('farm-fashion-music-note-aura','rare',28),
    ('farm-fashion-aurora-wisps','epic',10),
    ('farm-fashion-fire-orbit','epic',10),
    ('farm-fashion-solar-orbit','legendary',2)
$$;

create function farm_activity_private.fashion_slot(p_item text)
returns text language sql immutable set search_path='' as $$
  select case
    when p_item in ('santa-hat','star-halo','farm-fashion-straw-hat','farm-fashion-leaf-cap','farm-fashion-berry-beret',
      'farm-fashion-flower-crown','farm-fashion-mushroom-cap','farm-fashion-moon-clip','farm-fashion-fox-ears','farm-fashion-frost-crown',
      'farm-fashion-acorn-hood','farm-fashion-sunflower-band','farm-fashion-lavender-crown','farm-fashion-beekeeper-cap','farm-fashion-rabbit-ears','farm-fashion-snow-fox-ears','farm-fashion-rose-tiara','farm-fashion-twilight-tiara','farm-fashion-blossom-antenna','farm-fashion-aurora-crown')
      then 'head'
    when p_item in ('wing01','wing02','sakura-wings','farm-fashion-woven-basket','farm-fashion-blue-scarf','farm-fashion-sprout-pack',
      'farm-fashion-butterfly-cape','farm-fashion-ladybug-shell','farm-fashion-sun-wings',
      'farm-fashion-maple-fan','farm-fashion-bamboo-fan','farm-fashion-feather-pennants','farm-fashion-petal-fins','farm-fashion-windmill-pennant','farm-fashion-dragonfly-wings','farm-fashion-coral-fins','farm-fashion-peacock-fan','farm-fashion-moon-moth-wings','farm-fashion-phoenix-wings') then 'back'
    when p_item in ('firefly-aura','farm-fashion-clover-charm','farm-fashion-tiny-lantern','farm-fashion-rain-cloud',
      'farm-fashion-crystal-orbit','farm-fashion-comet-trail','farm-fashion-galaxy-halo',
      'farm-fashion-floating-bee','farm-fashion-mini-duck','farm-fashion-bubble-charm','farm-fashion-autumn-leaves','farm-fashion-daisy-charm','farm-fashion-koi-wisp','farm-fashion-music-note-aura','farm-fashion-aurora-wisps','farm-fashion-fire-orbit','farm-fashion-solar-orbit') then 'other'
    else null end
$$;

create function farm_activity_private.fashion_owned(p_state jsonb,p_item text)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(case when farm_activity_private.fashion_slot(p_item) is not null and
    jsonb_typeof(p_state->'harvestInventory'->p_item)='number'
    then (p_state->'harvestInventory'->>p_item)::numeric>0 else false end,false)
$$;

-- Normalize any explicit modern slots separately, rejecting any cross-category,
-- unknown or unowned item. Legacy snapshots resolve their former one-effect
-- selection + Santa hat. If both conflict at head, the owned Santa hat wins.
create function farm_activity_private.fashion_slots(p_state jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb:='{"head":null,"back":null,"other":null}'::jsonb;
  slot text; item text;
begin
  if jsonb_typeof(p_state->'equippedFashion')='object' then
    foreach slot in array array['head','back','other'] loop
      item:=p_state->'equippedFashion'->>slot;
      if farm_activity_private.fashion_slot(item)=slot and farm_activity_private.fashion_owned(p_state,item) then
        result:=jsonb_set(result,array[slot],to_jsonb(item));
      end if;
    end loop;
  else
    item:=p_state->>'equippedWing';
    if item is null or farm_activity_private.fashion_slot(item) is null or item='santa-hat' then
      item:=case when p_state->'wingEquipped'='true'::jsonb then 'wing01' else null end;
    end if;
    slot:=farm_activity_private.fashion_slot(item);
    if slot is not null and farm_activity_private.fashion_owned(p_state,item) then
      result:=jsonb_set(result,array[slot],to_jsonb(item));
    end if;
    if p_state->'santaHatEquipped'='true'::jsonb and farm_activity_private.fashion_owned(p_state,'santa-hat') then
      result:=jsonb_set(result,'{head}',to_jsonb('santa-hat'::text));
    end if;
  end if;
  return result;
end $$;

-- Modern fields are the only authority after migration of an individual save.
-- Projection for old views: back > non-Santa head > other, plus independent
-- Santa flag iff the active head slot is actually Santa Hat.
create function farm_activity_private.fashion_projection(p_slots jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_build_object('equippedWing',wing,'wingEquipped',coalesce(wing='wing01',false),
    'santaHatEquipped',coalesce(p_slots->>'head'='santa-hat',false))
  from (select coalesce(p_slots->>'back',nullif(p_slots->>'head','santa-hat'),p_slots->>'other') wing) projected
$$;

-- Called after the existing inventory guard on ordinary saves, and after an
-- authorized admin inventory edit. Legacy states preserve the old two-field
-- behavior until the first explicit modern write, so old clients may still
-- equip/unequip. Once modernized, old clients cannot erase or overwrite slots
-- via their legacy autosaves. Existing non-fashion progress saves normally.
create function farm_activity_private.fashion_reconcile(p_state jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare slots jsonb; item text; hat boolean;
begin
  if jsonb_typeof(p_state->'equippedFashion')='object' then
    slots:=farm_activity_private.fashion_slots(p_state);
    return p_state||jsonb_build_object('equippedFashion',slots)||farm_activity_private.fashion_projection(slots);
  end if;
  item:=p_state->>'equippedWing';
  if item is null or farm_activity_private.fashion_slot(item) is null or item='santa-hat' then
    item:=case when p_state->'wingEquipped'='true'::jsonb then 'wing01' else null end;
  end if;
  if not farm_activity_private.fashion_owned(p_state,item) then item:=null; end if;
  hat:=coalesce(p_state->'santaHatEquipped'='true'::jsonb,false) and farm_activity_private.fashion_owned(p_state,'santa-hat');
  return (p_state-'equippedFashion')||jsonb_build_object('equippedWing',item,'wingEquipped',coalesce(item='wing01',false),'santaHatEquipped',hat);
end $$;

create function farm_activity_private.fashion_save(p_state jsonb,p_prior jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
begin
  if p_state->>'fashionCatalogVersion'='2' then
    if jsonb_typeof(p_state->'equippedFashion') is distinct from 'object' or
      not (p_state->'equippedFashion' ?& array['head','back','other']) then
      raise exception 'Invalid fashion equipment';
    end if;
    -- Explicit null means unequip; malformed/wrong-slot/unowned IDs normalize
    -- to null without falling back to the legacy projection.
  elsif jsonb_typeof(p_prior->'equippedFashion')='object' then
    -- Do not trust old clients to echo fields they do not understand.
    p_state:=p_state||jsonb_build_object('equippedFashion',p_prior->'equippedFashion');
  else
    p_state:=p_state-'equippedFashion';
  end if;
  return farm_activity_private.fashion_reconcile(p_state);
end $$;

revoke all on function farm_activity_private.fashion_slot(text),
  farm_activity_private.fashion_owned(jsonb,text),
  farm_activity_private.fashion_slots(jsonb),
  farm_activity_private.fashion_projection(jsonb),
  farm_activity_private.fashion_reconcile(jsonb),
  farm_activity_private.fashion_save(jsonb,jsonb) from public,anon,authenticated;

do $migration$
declare original text; changed text;
begin
  -- In-game Admin (farm_staff) can test the closed crate as well as the
  -- dashboard administrator. Do not open the sale or modify role records.
  original:=pg_get_functiondef('public.farm_draw_fashion(uuid,bigint,bigint,text)'::regprocedure);
  changed:=replace(original,$old$if sale_enabled is distinct from true and not exists($old$,
    $new$if sale_enabled is distinct from true and not coalesce(public.farm_is_staff(),false) and not exists($new$);
  if changed=original then raise exception 'Missing closed fashion sale marker';end if;
  execute changed;

  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,$old$state:=state-'fashionCatalogVersion';$old$,
    $new$state:=farm_activity_private.fashion_save(state,old_state);
  state:=state-'fashionCatalogVersion';$new$);
  if changed=original then raise exception 'Missing fashion catalog marker';end if;
  execute changed;

  original:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  changed:=replace(original,'|farm-fashion-galaxy-halo|','|farm-fashion-galaxy-halo|farm-fashion-acorn-hood|farm-fashion-sunflower-band|farm-fashion-lavender-crown|farm-fashion-beekeeper-cap|farm-fashion-rabbit-ears|farm-fashion-snow-fox-ears|farm-fashion-rose-tiara|farm-fashion-twilight-tiara|farm-fashion-blossom-antenna|farm-fashion-aurora-crown|farm-fashion-maple-fan|farm-fashion-bamboo-fan|farm-fashion-feather-pennants|farm-fashion-petal-fins|farm-fashion-windmill-pennant|farm-fashion-dragonfly-wings|farm-fashion-coral-fins|farm-fashion-peacock-fan|farm-fashion-moon-moth-wings|farm-fashion-phoenix-wings|farm-fashion-floating-bee|farm-fashion-mini-duck|farm-fashion-bubble-charm|farm-fashion-autumn-leaves|farm-fashion-daisy-charm|farm-fashion-koi-wisp|farm-fashion-music-note-aura|farm-fashion-aurora-wisps|farm-fashion-fire-orbit|farm-fashion-solar-orbit|');
  if changed=original then raise exception 'Missing admin 20-item allowlist marker';end if;
  original:=changed;
  changed:=replace(original,$old$state:=state||jsonb_build_object('saveSource','admin','adminRevision'$old$,
    $new$if farm_activity_private.fashion_slot(id) is not null then state:=farm_activity_private.fashion_reconcile(state);end if;
  state:=state||jsonb_build_object('saveSource','admin','adminRevision'$new$);
  if changed=original then raise exception 'Missing admin fashion removal marker';end if;
  execute changed;

  original:=pg_get_functiondef('public.farm_staff_grant_self(text,integer,uuid,bigint,text)'::regprocedure);
  changed:=replace(original,'|farm-fashion-galaxy-halo|','|farm-fashion-galaxy-halo|farm-fashion-acorn-hood|farm-fashion-sunflower-band|farm-fashion-lavender-crown|farm-fashion-beekeeper-cap|farm-fashion-rabbit-ears|farm-fashion-snow-fox-ears|farm-fashion-rose-tiara|farm-fashion-twilight-tiara|farm-fashion-blossom-antenna|farm-fashion-aurora-crown|farm-fashion-maple-fan|farm-fashion-bamboo-fan|farm-fashion-feather-pennants|farm-fashion-petal-fins|farm-fashion-windmill-pennant|farm-fashion-dragonfly-wings|farm-fashion-coral-fins|farm-fashion-peacock-fan|farm-fashion-moon-moth-wings|farm-fashion-phoenix-wings|farm-fashion-floating-bee|farm-fashion-mini-duck|farm-fashion-bubble-charm|farm-fashion-autumn-leaves|farm-fashion-daisy-charm|farm-fashion-koi-wisp|farm-fashion-music-note-aura|farm-fashion-aurora-wisps|farm-fashion-fire-orbit|farm-fashion-solar-orbit|');
  if changed=original then raise exception 'Missing staff 20-item allowlist marker';end if;
  execute changed;

  -- Existing staff-walk presence payload already calls this helper. Extend
  -- only its visual result, keep current role/online/visibility checks and
  -- do not transmit inventory, gold or any other private snapshot fields.
  original:=pg_get_functiondef('farm_activity_private.walk_appearance(text,jsonb)'::regprocedure);
  changed:=replace(original,$old$'farm-fashion-galaxy-halo')$old$,$new$'farm-fashion-galaxy-halo','farm-fashion-acorn-hood','farm-fashion-sunflower-band','farm-fashion-lavender-crown','farm-fashion-beekeeper-cap','farm-fashion-rabbit-ears','farm-fashion-snow-fox-ears','farm-fashion-rose-tiara','farm-fashion-twilight-tiara','farm-fashion-blossom-antenna','farm-fashion-aurora-crown','farm-fashion-maple-fan','farm-fashion-bamboo-fan','farm-fashion-feather-pennants','farm-fashion-petal-fins','farm-fashion-windmill-pennant','farm-fashion-dragonfly-wings','farm-fashion-coral-fins','farm-fashion-peacock-fan','farm-fashion-moon-moth-wings','farm-fashion-phoenix-wings','farm-fashion-floating-bee','farm-fashion-mini-duck','farm-fashion-bubble-charm','farm-fashion-autumn-leaves','farm-fashion-daisy-charm','farm-fashion-koi-wisp','farm-fashion-music-note-aura','farm-fashion-aurora-wisps','farm-fashion-fire-orbit','farm-fashion-solar-orbit')$new$);
  if changed=original then raise exception 'Missing walk 20-item allowlist marker';end if;
  original:=changed;
  changed:=replace(original,$old$return jsonb_build_object('outfit',outfit,'wing',wing,'hat',hat);$old$,
    $new$return jsonb_build_object('outfit',outfit,
      'fashion',farm_activity_private.fashion_slots(p_snapshot),
      'wing',farm_activity_private.fashion_projection(farm_activity_private.fashion_slots(p_snapshot))->'equippedWing',
      'hat',farm_activity_private.fashion_projection(farm_activity_private.fashion_slots(p_snapshot))->'santaHatEquipped');$new$);
  if changed=original then raise exception 'Missing staff appearance return marker';end if;
  execute changed;
end $migration$;
