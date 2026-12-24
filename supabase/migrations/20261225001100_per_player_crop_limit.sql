do $migration$
declare
  original text := pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  updated text;
begin
  updated := replace(original,
    $$where p->>'plantedAt' is not null)>=18 then raise exception 'Crop limit reached'$$,
    $$where p->>'plantedAt' is not null and coalesce(p->>'plantedBy',target::text)=me::text)>=18 then raise exception 'ปลูกได้สูงสุด 18 ต้นต่อคนในฟาร์มนี้'$$);
  if updated = original then raise exception 'Missing shared crop limit'; end if;
  execute updated;
end
$migration$;