-- Catalog support only: no recipients, rewards, purchases, prices or row rewrites.
-- Protect the freshly supported inventory keys just like Wing01/Wing02/Santa Hat.
do $migration$
declare original text; changed text; patched text;
begin
  original:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  changed:=replace(original,'|santa-hat|','|santa-hat|firefly-aura|sakura-wings|star-halo|');
  if changed=original then raise exception 'Missing cosmetic item allowlist marker';end if;
  execute changed;
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,
    $old$'santa-hat',coalesce((old_state->'harvestInventory'->>'santa-hat')::int,0))$old$,
    $new$'santa-hat',coalesce((old_state->'harvestInventory'->>'santa-hat')::int,0),
          'firefly-aura',coalesce((old_state->'harvestInventory'->>'firefly-aura')::int,0),
          'sakura-wings',coalesce((old_state->'harvestInventory'->>'sakura-wings')::int,0),
          'star-halo',coalesce((old_state->'harvestInventory'->>'star-halo')::int,0))$new$);
  if changed=original then raise exception 'Missing cosmetic save guard marker';end if;
  patched:=replace(changed,
    $old$state:=state||jsonb_build_object('saveSource',source);$old$,
    $new$if state->>'equippedWing' in ('firefly-aura','sakura-wings','star-halo') and
    coalesce((old_state->'harvestInventory'->>(state->>'equippedWing'))::int,0)<=0 then
    state:=state||jsonb_build_object('equippedWing',null,'wingEquipped',false);
  end if;
  state:=state||jsonb_build_object('saveSource',source);$new$);
  if patched=changed then raise exception 'Missing save source marker';end if;
  execute patched;
end $migration$;
