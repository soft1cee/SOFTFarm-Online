do $migration$
declare def text; patched text;
begin
  def:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
  patched:=replace(def,'|wing01|','|wing01|wing02|');
  if patched=def then raise exception 'Missing admin item whitelist'; end if;
  execute patched;

  def:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  patched:=replace(def,$old$jsonb_build_object('wing01',coalesce((old_state->'harvestInventory'->>'wing01')::int,0))$old$,$new$jsonb_build_object('wing01',coalesce((old_state->'harvestInventory'->>'wing01')::int,0),'wing02',coalesce((old_state->'harvestInventory'->>'wing02')::int,0))$new$);
  if patched=def then raise exception 'Missing farm save marker'; end if;
  execute patched;
end $migration$;
