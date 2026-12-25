do $migration$
declare def text; patched text;
begin
  def:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  patched:=replace(def,'|cow-feed|crop-thief-', '|cow-feed|wing01|crop-thief-');
  if patched=def then raise exception 'Missing admin item whitelist'; end if;
  execute patched;

  def:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  patched:=replace(def,$$  state:=state||jsonb_build_object('saveSource',source);$$,$$
  state:=jsonb_set(state,'{harvestInventory}',coalesce(state->'harvestInventory','{}'::jsonb)
    || jsonb_build_object('wing01',coalesce((old_state->'harvestInventory'->>'wing01')::int,0)));
  state:=state||jsonb_build_object('saveSource',source);$$);
  if patched=def then raise exception 'Missing farm save marker'; end if;
  execute patched;
end $migration$;
