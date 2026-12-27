-- Batch watering: one authoritative map update, no actor inventory write.
-- Each intent has immutable plant identity; repeats/stale clicks do not write.
create function public.coop_water_batch(target uuid,p_tiles jsonb,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid(); actor jsonb; farm jsonb; plots jsonb; plot jsonb;
  v jsonb; col int; row_no int; planted bigint; stamp bigint; rate numeric;
  watered jsonb:='[]'::jsonb; skipped jsonb:='[]'::jsonb;
  seen jsonb:='{}'::jsonb; identity text; reason text;
begin
  if me is null or target is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501'; end if;
  if jsonb_typeof(p_tiles) is distinct from 'array' then raise exception 'Invalid water batch'; end if;
  if jsonb_array_length(p_tiles)<1 or jsonb_array_length(p_tiles)>12 then raise exception 'Invalid water batch size'; end if;
  for v in select value from jsonb_array_elements(p_tiles) loop
    if jsonb_typeof(v) is distinct from 'object'
      or jsonb_typeof(v->'col') is distinct from 'number'
      or jsonb_typeof(v->'row') is distinct from 'number'
      or jsonb_typeof(v->'plantedAt') is distinct from 'number'
      or v->>'col' !~ '^-?[0-9]{1,2}$' or v->>'row' !~ '^[0-9]{1,2}$'
      or v->>'plantedAt' !~ '^[0-9]{1,15}$' then raise exception 'Invalid water intent'; end if;
    col:=(v->>'col')::int; row_no:=(v->>'row')::int; planted:=(v->>'plantedAt')::bigint;
    if planted<=0 or not ((col between 4 and 16 and col<>10 and row_no between 10 and 20 and row_no not in (13,17))
      or (col between -8 and 2 and col not in (-5,-1) and row_no between 9 and 21 and row_no<>15))
      then raise exception 'Invalid water tile'; end if;
  end loop;
  perform 1 from public.coop_rooms where owner_id=target for share;
  if not found then raise exception 'Room closed'; end if;
  if me<>target and (
    not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds')
    or not exists(select 1 from public.friend_requests f where f.status='accepted' and
      ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))))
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
    or not exists(select 1 from public.friend_requests f where f.status='accepted' and
      ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))))
    then raise exception 'Action not allowed' using errcode='42501'; end if;
  select f.snapshot into actor from public.farms f where f.owner_id=me for update;
  if actor is null then raise exception 'Player farm missing'; end if;
  if actor->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.'; end if;
  if me=target then farm:=actor;
  else select f.snapshot into farm from public.farms f where f.owner_id=target for update; end if;
  if farm is null then raise exception 'Farm missing'; end if;
  plots:=coalesce(farm->'plots','[]'::jsonb);
  stamp:=floor(extract(epoch from clock_timestamp())*1000);
  rate:=1+coalesce(public.coop_growth_percent(target),0)/100.0;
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
    elsif plot->>'wateredAt' is not null then reason:='already_watered'; end if;
    if reason is not null then
      skipped:=skipped||jsonb_build_array(jsonb_build_object('col',col,'row',row_no,'plantedAt',planted,'reason',reason)); continue;
    end if;
    plot:=plot||jsonb_build_object('wateredAt',stamp,'growthRate',rate);
    select coalesce(jsonb_agg(case when (value->>'col')::int=col and (value->>'row')::int=row_no then plot else value end),'[]'::jsonb)
      into plots from jsonb_array_elements(plots);
    watered:=watered||jsonb_build_array(v);
  end loop;
  if jsonb_array_length(watered)>0 then
    farm:=farm||jsonb_build_object('plots',plots,'saveSource','coop');
    update public.farms set snapshot=farm,updated_at=now() where owner_id=target;
  end if;
  return jsonb_build_object('plots',plots,'watered',watered,'skipped',skipped);
end $$;
revoke all on function public.coop_water_batch(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.coop_water_batch(uuid,jsonb,text) to authenticated;
