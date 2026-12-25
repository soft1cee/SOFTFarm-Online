do $migration$
declare original text; updated text;
begin
  original:=pg_get_functiondef('public.farm_fishing(text,numeric,numeric)'::regprocedure);
  updated:=replace(original,$old$when roll<935 then 'tomato-lv1'$old$,
    $new$when roll<935 then 'turnip-lv'||(1+floor(random()*5))::int$new$);
  if original=updated then raise exception 'Missing tomato fishing reward'; end if;
  execute updated;
end $migration$;
