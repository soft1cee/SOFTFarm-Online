do $migration$
declare
 definition text:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
 updated text;
begin
 updated:=replace(definition,$$if me<>target and ((action not in ('steal','harvest') and not(action=any(permitted))) or$$,
 $$if me<>target and ($$);
 if updated=definition then raise exception 'Missing Co-op tool restriction'; end if;
 definition:=updated;
 updated:=replace(definition,$$elsif action='water' then$$,
 $$elsif action='water' then
    if me<>target and coalesce(plot->>'plantedBy',target::text)<>me::text then
      raise exception 'รดน้ำได้เฉพาะพืชที่ปลูกเอง';
    end if;$$);
 if updated=definition then raise exception 'Missing Co-op watering branch'; end if;
 execute updated;
end
$migration$;
