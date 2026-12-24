do $migration$
declare
  original text:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  updated text;
begin
  updated:=replace(original,
    $$if action='hoe' then$$,
    $$if action='hoe' then
    if (select count(*) from jsonb_array_elements(plots) as p(tile)
        where tile->>'tilled'='true' and coalesce(tile->>'tilledBy',target::text)=me::text)>=18 then
      raise exception 'พรวนดินได้สูงสุด 18 ช่อง กรุณาเก็บเกี่ยวเพื่อคืนพื้นที่';
    end if;$$);
  if updated=original then raise exception 'Missing co-op tilling branch'; end if;
  original:=updated;
  updated:=replace(updated,
    $$'tilled',true,'wateredAt',null$$,
    $$'tilled',true,'tilledBy',me::text,'wateredAt',null$$);
  if updated=original then raise exception 'Missing co-op plot initialization'; end if;
  execute updated;
end
$migration$;
