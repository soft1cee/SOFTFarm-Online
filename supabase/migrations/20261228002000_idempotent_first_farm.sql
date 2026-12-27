-- First-world creation is retriable and safe when two tabs load a new account.
-- Keep the authoritative validation and all existing save behavior unchanged.
do $migration$
declare original text; changed text;
begin
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,
    'select snapshot into old_state from public.farms where owner_id=me for update;',
    'select snapshot into old_state from public.farms where owner_id=me for update;
  if source=''initial-farm'' and old_state is not null then return; end if;');
  if changed=original then raise exception 'Missing first-farm lock/read anchor';end if;
  execute changed;
end $migration$;
