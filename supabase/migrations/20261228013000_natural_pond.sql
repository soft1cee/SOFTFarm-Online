-- Match the hand-shaped polygon in src/world/pondGeometry.ts.
CREATE OR REPLACE FUNCTION public.farm_natural_pond_fishing(px numeric,py numeric)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE ys constant integer[] := ARRAY[360,376,408,448,488,528,568,608,648,688,728,768,800,864,904,944,984,1024,1064,1104,1144,1184,1210,1224];
  ls constant integer[] := ARRAY[1186,1136,1082,1043,1018,1036,1054,1038,1008,1012,1030,1038,1028,1024,1006,1012,1037,1066,1055,1032,1046,1100,1140,1186];
  rs constant integer[] := ARRAY[1186,1232,1278,1300,1338,1350,1358,1340,1314,1306,1344,1352,1348,1348,1330,1314,1326,1350,1348,1320,1284,1258,1222,1186];
  i integer; side integer; x1 double precision; x2 double precision;
  y1 double precision; y2 double precision; dx double precision; dy double precision;
  t double precision; best double precision := 100000000;
  xx double precision := px; yy double precision := py; inside boolean := false;
BEGIN
  IF px<950 OR px>1410 OR py<310 OR py>1274 THEN RETURN false; END IF;
  FOR i IN 1..array_length(ys,1)-1 LOOP
    y1:=ys[i]; y2:=ys[i+1]; dy:=y2-y1;
    IF yy BETWEEN y1 AND y2 THEN
      t:=(yy-y1)/dy;
      inside:=xx BETWEEN (ls[i]+(ls[i+1]-ls[i])*t) AND (rs[i]+(rs[i+1]-rs[i])*t);
    END IF;
    FOR side IN 1..2 LOOP
      x1:=CASE WHEN side=1 THEN ls[i] ELSE rs[i] END;
      x2:=CASE WHEN side=1 THEN ls[i+1] ELSE rs[i+1] END;
      dx:=x2-x1;
      t:=greatest(0,least(1,((xx-x1)*dx+(yy-y1)*dy)/(dx*dx+dy*dy)));
      best:=least(best,(xx-x1-t*dx)^2+(yy-y1-t*dy)^2);
    END LOOP;
  END LOOP;
  IF inside THEN RETURN py BETWEEN 814 AND 862; END IF;
  RETURN best BETWEEN 16 AND 2304;
END $$;
REVOKE ALL ON FUNCTION public.farm_natural_pond_fishing(numeric,numeric) FROM PUBLIC,anon,authenticated;

DO $migration$
DECLARE definition text;
  old_predicate constant text := 'not (
    (((spot_x-1184)/180)^2+((spot_y-792)/432)^2 between 1.03 and 1.36)
    or (((spot_x-1184)/180)^2+((spot_y-792)/432)^2<=1
      and spot_x between 1004 and 1364 and spot_y between 814 and 862)
  )';
  new_predicate constant text := 'not public.farm_natural_pond_fishing(spot_x,spot_y)';
BEGIN
  SELECT replace(pg_get_functiondef('public.farm_fishing(text,numeric,numeric)'::regprocedure),chr(13),'') INTO definition;
  IF strpos(definition,replace(old_predicate,chr(13),''))>0 THEN
    EXECUTE replace(definition,replace(old_predicate,chr(13),''),new_predicate);
  ELSIF strpos(definition,new_predicate)=0 THEN
    RAISE EXCEPTION 'Unexpected farm_fishing proximity predicate; migration aborted';
  END IF;
END
$migration$;
