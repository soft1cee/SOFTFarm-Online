-- Rain waters newly planted seeds automatically during the rain season.
do $migration$
declare original text; revised text;
begin
  original:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  revised:=replace(original,
    $a$'plantedAt',stamp,'wateredAt',null,'cropId',crop,'cropLevel',lvl,'plantedBy',me::text$a$,
    $a$'plantedAt',stamp,'wateredAt',case when mod(stamp,3600000)>=900000 and mod(stamp,3600000)<1500000 then stamp else null end,'growthRate',1 + coalesce(public.coop_growth_percent(target),0)/100.0,'cropId',crop,'cropLevel',lvl,'plantedBy',me::text$a$);
  if revised=original then raise exception 'Unexpected seed function'; end if;
  execute revised;
end $migration$;
