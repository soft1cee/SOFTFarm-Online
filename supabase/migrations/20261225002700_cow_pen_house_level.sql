do $migration$
declare original text; updated text;
begin
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  updated:=replace(original,$old$  foreach crop in array$old$,$new$  if (state->>'houseLevel')::int < 3
    and state->'animalZonesUnlocked'->>'cow'='true'
    and coalesce(old_state->'animalZonesUnlocked'->>'cow','false')<>'true'
  then
    raise exception 'ต้องอัปเกรดบ้านเป็นขั้น 3 ก่อนปลดล็อกคอกวัว';
  end if;
  foreach crop in array$new$);
  if original=updated then raise exception 'Missing farm save validation anchor'; end if;
  execute updated;
end $migration$;
