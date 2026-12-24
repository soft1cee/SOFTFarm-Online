do $migration$
declare
 definition text:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
 updated text;
begin
 updated:=replace(definition,$$if not found then raise exception 'Room closed'; end if;$$,
 $$if not found and (me<>target or action not in ('harvest','steal')) then raise exception 'Room closed'; end if;$$);
 if updated=definition then raise exception 'Missing room check'; end if;
 definition:=updated;
 updated:=replace(definition,$$if me=target or coalesce(plot->>'plantedBy',target::text)=me::text then$$,
 $$if coalesce(plot->>'plantedBy',target::text)=me::text then$$);
 if updated=definition then raise exception 'Missing thief ownership check'; end if;
 definition:=updated;
 updated:=replace(definition,$$harvest:=jsonb_set(harvest,array[crop],to_jsonb(coalesce((harvest->>crop)::int,0)+greatest(1,qty)));$$,
 $$if action='steal' or coalesce(plot->>'plantedBy',target::text)=me::text then
      harvest:=jsonb_set(harvest,array[crop],to_jsonb(coalesce((harvest->>crop)::int,0)+greatest(1,qty)));
    end if;$$);
 if updated=definition then raise exception 'Missing harvest reward'; end if;
 execute updated;
end
$migration$;
