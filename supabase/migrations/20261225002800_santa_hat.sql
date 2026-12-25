do $migration$
declare def text; patched text;
begin
  def:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  patched:=replace(def,'|wing02|','|wing02|santa-hat|');
  if patched=def then raise exception 'Missing cosmetic whitelist'; end if;
  execute patched;
  def:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  patched:=replace(def,
    $old$'wing02',coalesce((old_state->'harvestInventory'->>'wing02')::int,0))$old$,
    $new$'wing02',coalesce((old_state->'harvestInventory'->>'wing02')::int,0),
          'santa-hat',coalesce((old_state->'harvestInventory'->>'santa-hat')::int,0))$new$);
  if patched=def then raise exception 'Missing cosmetic save guard'; end if;
  execute patched;
end $migration$;
