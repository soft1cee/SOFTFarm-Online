-- Reuse existing quota/harvest responses; no writes or extra requests.
-- Keep the server's maturity checks and security/ownership unchanged.
do $migration$
declare original text; changed text; marker text;
begin
  original:=pg_get_functiondef('public.farm_plot_quota(uuid)'::regprocedure);
  marker:='return farm_activity_private.quota_for(me,coalesce(p_map,me),state);';
  changed:=replace(original,marker,'return farm_activity_private.quota_for(me,coalesce(p_map,me),state)||jsonb_build_object(''serverNow'',floor(extract(epoch from clock_timestamp())*1000)::bigint);');
  if changed=original or strpos(changed,marker)>0 then raise exception 'Unexpected quota definition'; end if;
  execute changed;
  original:=pg_get_functiondef('public.coop_harvest_batch(uuid,jsonb,text)'::regprocedure);
  marker:='return jsonb_build_object(''actor'',actor,';
  if (length(original)-length(replace(original,marker,'')))/length(marker)<>2 then raise exception 'Unexpected harvest return count'; end if;
  changed:=replace(original,marker,'return jsonb_build_object(''actor'',actor,''serverNow'',floor(extract(epoch from clock_timestamp())*1000)::bigint,');
  execute changed;
end $migration$;
