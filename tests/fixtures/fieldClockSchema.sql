CREATE OR REPLACE FUNCTION public.coop_harvest_batch(target uuid, p_tiles jsonb, p_reset_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid:=auth.uid(); actor jsonb; farm jsonb; plots jsonb; plot jsonb;
  v jsonb; col int; row_no int; planted bigint; crop text; lvl int; qty int; duration numeric; rate numeric;
  harvest jsonb; seeds jsonb; harvested jsonb:='[]'::jsonb; skipped jsonb:='[]'::jsonb;
  seen jsonb:='{}'::jsonb; identity text; reason text; credit boolean; awarded int;
  stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
  if me is null or target is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501'; end if;
  if jsonb_typeof(p_tiles) is distinct from 'array' then raise exception 'Invalid harvest batch'; end if;
  if jsonb_array_length(p_tiles)<1 or jsonb_array_length(p_tiles)>12 then raise exception 'Invalid harvest batch size'; end if;

  -- Validate every address and crop identity before executing the transaction.
  for v in select value from jsonb_array_elements(p_tiles) loop
    if jsonb_typeof(v) is distinct from 'object'
      or jsonb_typeof(v->'col') is distinct from 'number'
      or jsonb_typeof(v->'row') is distinct from 'number'
      or jsonb_typeof(v->'plantedAt') is distinct from 'number'
      or v->>'col' !~ '^-?[0-9]{1,2}$' or v->>'row' !~ '^[0-9]{1,2}$'
      or v->>'plantedAt' !~ '^[0-9]{1,15}$' then raise exception 'Invalid harvest intent'; end if;
    col:=(v->>'col')::int; row_no:=(v->>'row')::int; planted:=(v->>'plantedAt')::bigint;
    if planted<=0 or not ((col between 4 and 16 and col<>10 and row_no between 10 and 20 and row_no not in (13,17))
      or (col between -8 and 2 and col not in (-5,-1) and row_no between 9 and 21 and row_no<>15)
      or (col between 17 and 19 and row_no between 10 and 12))
      then raise exception 'Invalid harvest tile'; end if;
  end loop;

  -- Match existing room lock and actor/target advisory-lock ordering.
  perform 1 from public.coop_rooms where owner_id=target for share;
  if not found and me<>target then raise exception 'Room closed'; end if;
  if me<>target and (
    not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds')
    or (not farm_activity_private.can_walk() and not exists(select 1 from public.friend_requests f where f.status='accepted' and
      ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target)))))
    then raise exception 'Action not allowed' using errcode='42501'; end if;
  if me::text<target::text then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text,0));
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text,0));
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
  end if;
  if me<>target and (
    not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds')
    or (not farm_activity_private.can_walk() and not exists(select 1 from public.friend_requests f where f.status='accepted' and
      ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target)))))
    then raise exception 'Action not allowed' using errcode='42501'; end if;
  select f.snapshot into actor from public.farms f where f.owner_id=me for update;
  if actor is null then raise exception 'Player farm missing'; end if;
  if actor->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.'; end if;
  if me=target then farm:=actor;
  else select f.snapshot into farm from public.farms f where f.owner_id=target for update; end if;
  if farm is null then raise exception 'Farm missing'; end if;
  plots:=coalesce(farm->'plots','[]'::jsonb);
  seeds:=coalesce(actor->'seedInventory',jsonb_build_object('turnip-lv1',coalesce((actor->>'seeds')::int,0)));
  harvest:=coalesce(actor->'harvestInventory',jsonb_build_object('turnip',coalesce((actor->>'turnips')::int,0)));
  -- Re-evaluate maturity on the server after locks are obtained.
  stamp:=floor(extract(epoch from clock_timestamp())*1000);
  for v in select value from jsonb_array_elements(p_tiles) loop
    col:=(v->>'col')::int; row_no:=(v->>'row')::int; planted:=(v->>'plantedAt')::bigint;
    identity:=col::text||','||row_no::text||':'||planted::text;
    if seen ? identity then continue; end if;
    seen:=seen||jsonb_build_object(identity,true);
    reason:=null; plot:=null;
    select value into plot from jsonb_array_elements(plots)
      where (value->>'col')::int=col and (value->>'row')::int=row_no limit 1;
    if plot is null or (plot->>'plantedAt')::bigint is distinct from planted then reason:='stale';
    elsif me<>target and coalesce(plot->>'plantedBy',target::text)<>me::text then reason:='not_owner';
    else
      crop:=plot->>'cropId'; lvl:=(plot->>'cropLevel')::int;
      if crop is null or lvl is null or plot->>'wateredAt' is null then reason:='not_ready';
      else
        select growth_minutes,yield_multiplier into duration,qty from public.crop_level_settings where crop_id=crop and level=lvl;
        rate:=coalesce((plot->>'growthRate')::numeric,1);
        if duration is null or rate<=0 or public.farm_growth_clock(stamp)-public.farm_growth_clock((plot->>'wateredAt')::bigint)<duration*60000/rate
          then reason:='not_ready'; end if;
      end if;
    end if;
    if reason is not null then
      skipped:=skipped||jsonb_build_array(jsonb_build_object('col',col,'row',row_no,'plantedAt',planted,'reason',reason));
      continue;
    end if;
    credit:=coalesce(plot->>'plantedBy',target::text)=me::text;
    awarded:=case when credit then greatest(1,qty) else 0 end;
    if credit then harvest:=jsonb_set(harvest,array[crop],to_jsonb(coalesce((harvest->>crop)::int,0)+awarded)); end if;
    select coalesce(jsonb_agg(value),'[]'::jsonb) into plots from jsonb_array_elements(plots)
      where not ((value->>'col')::int=col and (value->>'row')::int=row_no);
    harvested:=harvested||jsonb_build_array(jsonb_build_object('col',col,'row',row_no,'plantedAt',planted,'quantity',awarded,'credited',credit));
  end loop;
  -- An identical replay, stale click or failed harvest never writes farm state.
  if jsonb_array_length(harvested)=0 then
    return jsonb_build_object('actor',actor,'plotRevision',coalesce((case when me=target then actor else farm end->>'plotRevision')::bigint,0),'plots',plots,'harvested',harvested,'skipped',skipped);
  end if;
  actor:=(actor-'adminItem')||jsonb_build_object('seedInventory',seeds,'harvestInventory',harvest,
    'seeds',coalesce((seeds->>'turnip-lv1')::int,0),'turnips',coalesce((harvest->>'turnip')::int,0),
    -- Prevent an unacknowledged batch from being overwritten by a stale autosave.
    'adminRevision',coalesce((actor->>'adminRevision')::bigint,0)+1,
    'harvestRevision',coalesce((actor->>'adminRevision')::bigint,0)+1,'saveSource','coop-harvest');
  if me=target then actor:=actor||jsonb_build_object('plots',plots);
    update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;
  else
    farm:=farm||jsonb_build_object('plots',plots,'saveSource','coop');
    update public.farms set snapshot=farm,updated_at=now() where owner_id=target returning snapshot into farm;
    update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;
  end if;
  return jsonb_build_object('actor',actor,'plotRevision',coalesce((case when me=target then actor else farm end->>'plotRevision')::bigint,0),'plots',plots,'harvested',harvested,'skipped',skipped);
end $function$

CREATE OR REPLACE FUNCTION public.farm_plot_quota(p_map uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid(); state jsonb;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501';end if;
  select snapshot into state from public.farms where owner_id=me;
  if state is null then raise exception 'Farm missing';end if;
  return farm_activity_private.quota_for(me,coalesce(p_map,me),state);
end $function$
