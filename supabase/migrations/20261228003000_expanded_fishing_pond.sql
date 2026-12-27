DO $migration$
DECLARE definition text;
  old_predicate constant text := '((spot_x-1184)/225)^2+((spot_y-592)/180)^2 not between 0.54 and 1.10';
  new_predicate constant text := 'not (
    (((spot_x-1184)/180)^2+((spot_y-792)/432)^2 between 1.03 and 1.36)
    or (((spot_x-1184)/180)^2+((spot_y-792)/432)^2<=1
      and spot_x between 1004 and 1364 and spot_y between 814 and 862)
  )';
BEGIN
  SELECT pg_get_functiondef('public.farm_fishing(text,numeric,numeric)'::regprocedure) INTO definition;
  IF strpos(definition,old_predicate)>0 THEN
    EXECUTE replace(definition,old_predicate,new_predicate);
  ELSIF strpos(definition,new_predicate)=0 THEN
    RAISE EXCEPTION 'Unexpected farm_fishing proximity predicate; migration aborted';
  END IF;
END
$migration$;
