do $migration$
declare original text; updated text;
begin
  original:=pg_get_functiondef('public.farm_fishing(text,numeric,numeric)'::regprocedure);
  updated:=replace(original,
    $old$case when roll<210 then 'fish-carp'$old$,
    $new$case when roll=209 then 'wing01' when roll<210 then 'fish-carp'$new$);
  if original=updated then raise exception 'Missing fishing reward table'; end if;
  execute updated;
end $migration$;
