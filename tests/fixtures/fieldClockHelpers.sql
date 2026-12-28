CREATE OR REPLACE FUNCTION farm_activity_private.map_plot_usage(p_player uuid, p_owner uuid, p_plots jsonb)
 RETURNS TABLE(tilled integer, planted integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select count(*) filter (where value->>'tilled'='true' and coalesce(value->>'tilledBy',p_owner::text)=p_player::text)::int,
    count(*) filter (where value->>'plantedAt' is not null and coalesce(value->>'plantedBy',p_owner::text)=p_player::text)::int
  from jsonb_array_elements(case when jsonb_typeof(p_plots)='array' then p_plots else '[]'::jsonb end)
$function$
;
CREATE OR REPLACE FUNCTION farm_activity_private.stamp_plot_revision()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare prior bigint:=0; changed boolean;
begin
  if TG_OP='UPDATE' then
    if jsonb_typeof(old.snapshot->'plotRevision')='number' and old.snapshot->>'plotRevision' ~ '^[0-9]{1,15}$'
      then prior:=(old.snapshot->>'plotRevision')::bigint; end if;
    changed:=old.snapshot->'plots' is distinct from new.snapshot->'plots'
      or old.snapshot->>'resetToken' is distinct from new.snapshot->>'resetToken';
  else changed:=coalesce(new.snapshot->'plots','[]'::jsonb)<>'[]'::jsonb; end if;
  new.snapshot:=new.snapshot||jsonb_build_object('plotRevision',prior+case when changed then 1 else 0 end);
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION farm_activity_private.can_walk()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.farm_staff s join auth.users u on u.id=s.player_id
    where s.player_id=auth.uid() and (u.banned_until is null or u.banned_until <= now()))
$function$
;
CREATE OR REPLACE FUNCTION farm_activity_private.plot_limit(state jsonb)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case state->>'houseLevel' when '2' then 24 when '3' then 30 when '4' then 36 when '5' then 36 else 18 end
$function$
;
CREATE OR REPLACE FUNCTION farm_activity_private.plot_usage(p_player uuid, p_exclude uuid DEFAULT NULL::uuid)
 RETURNS TABLE(tilled integer, planted integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(sum(u.tilled),0)::int,coalesce(sum(u.planted),0)::int
  from public.farms f
  cross join lateral farm_activity_private.map_plot_usage(p_player,f.owner_id,f.snapshot->'plots') u
  where (p_exclude is null or f.owner_id<>p_exclude)
    and (f.owner_id=p_player
      or f.snapshot->'plots' @> jsonb_build_array(jsonb_build_object('tilledBy',p_player::text))
      or f.snapshot->'plots' @> jsonb_build_array(jsonb_build_object('plantedBy',p_player::text)))
$function$
;
CREATE OR REPLACE FUNCTION farm_activity_private.quota_for(p_player uuid, p_map uuid, p_state jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('limit',farm_activity_private.plot_limit(p_state),
    'otherTilled',u.tilled,'otherPlanted',u.planted)
  from farm_activity_private.plot_usage(p_player,coalesce(p_map,p_player)) u
$function$
;
