do $migration$
declare
 definition text:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
 updated text;
begin
 updated:=replace(definition,$$action<>'steal' and not(action=any(permitted))$$,
 $$action not in ('steal','harvest') and not(action=any(permitted))$$);
 if updated=definition then raise exception 'Missing Co-op room permission check'; end if;
 execute updated;
end
$migration$;
