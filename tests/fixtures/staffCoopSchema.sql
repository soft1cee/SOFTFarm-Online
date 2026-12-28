CREATE OR REPLACE FUNCTION public.coop_join(target uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid();
begin
  if me is null or me=target then raise exception 'Invalid user'; end if;
  perform 1 from public.coop_rooms where owner_id=target for update;
  if not found then raise exception 'Room closed'; end if;
  if not exists(select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))) then raise exception 'Friends only'; end if;
  delete from public.coop_members where owner_id=target and seen_at<now()-interval '30 seconds';
  if not public.farm_is_staff()
    and not exists(select 1 from public.coop_members where owner_id=target and member_id=me)
    and (select count(*) from public.coop_members cm where cm.owner_id=target
         and not exists(select 1 from public.farm_staff s where s.player_id=cm.member_id))
      >= (case when exists(select 1 from public.farm_staff s where s.player_id=target) then 12 else 11 end) then raise exception 'Room full'; end if;
  insert into public.coop_members(owner_id,member_id) values(target,me)
    on conflict(owner_id,member_id) do update set seen_at=now();
end; $function$
;
CREATE OR REPLACE FUNCTION public.coop_request(target uuid, action text, tile_col integer, tile_row integer, seed text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := auth.uid(); permitted text[];
begin
  if me is null or me=target then raise exception 'Invalid user'; end if;
  if not exists(select 1 from public.coop_rooms where owner_id=target and opened_at>now()-interval '30 seconds') then raise exception 'Host offline'; end if;
  select allowed_tools into permitted from public.coop_rooms where owner_id=target;
  if permitted is null or not(action=any(permitted)) then raise exception 'Action not allowed'; end if;
  if not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds') then raise exception 'Join room first'; end if;
  if not exists(select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))) then raise exception 'Friends only'; end if;
  if tile_col is null or tile_row is null
        or not ((tile_col between 4 and 16 and tile_col<>10
                 and tile_row between 10 and 20 and tile_row not in (13,17))
             or (tile_col between -8 and 2 and tile_col not in (-5,-1)
                 and tile_row between 9 and 21 and tile_row<>15)
             or (tile_col between 17 and 19 and tile_row between 10 and 12))
    or action not in ('hoe','seed','water','harvest') then raise exception 'Invalid action'; end if;
  insert into public.coop_commands(owner_id,sender_id,tool,col,row,seed_id) values(target,me,action,tile_col,tile_row,seed);
end; $function$
;
CREATE OR REPLACE FUNCTION public.coop_act(target uuid, action text, tile_col integer, tile_row integer, seed text, hoe text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid:=auth.uid(); actor jsonb; farm jsonb; plots jsonb; plot jsonb; permitted text[];
  crop text; lvl integer; qty integer; duration numeric; charges integer; capacity integer;
  seeds jsonb; harvest jsonb; stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
  if me is null or target is null then raise exception 'Sign in required'; end if;
  if tile_col is null or tile_row is null
        or not ((tile_col between 4 and 16 and tile_col<>10
                 and tile_row between 10 and 20 and tile_row not in (13,17))
             or (tile_col between -8 and 2 and tile_col not in (-5,-1)
                 and tile_row between 9 and 21 and tile_row<>15)
             or (tile_col between 17 and 19 and tile_row between 10 and 12))
    or action not in ('hoe','seed','water','harvest','steal') then raise exception 'Invalid action'; end if;
  select allowed_tools into permitted from public.coop_rooms where owner_id=target for share;
  if not found and (me<>target or action not in ('harvest','steal')) then raise exception 'Room closed'; end if;
  if me<>target and (
    not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds') or
    not exists(select 1 from public.friend_requests f where f.status='accepted' and
      ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))))
    then raise exception 'Action not allowed'; end if;
  -- Serialize saves and actions for both accounts in a consistent order.
  if me::text < target::text then
    perform pg_advisory_xact_lock(hashtextextended(me::text,0));
    perform pg_advisory_xact_lock(hashtextextended(target::text,0));
  else
    perform pg_advisory_xact_lock(hashtextextended(target::text,0));
    perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  end if;
  select snapshot into actor from public.farms where owner_id=me for update;
  if actor is null then raise exception 'Player farm missing'; end if;
  if me=target then farm:=actor;
  else select snapshot into farm from public.farms where owner_id=target for update; end if;
  if farm is null then raise exception 'Farm missing'; end if;
  plots:=coalesce(farm->'plots','[]'::jsonb);
  select value into plot from jsonb_array_elements(plots) where (value->>'col')::int=tile_col and (value->>'row')::int=tile_row limit 1;
  seeds:=coalesce(actor->'seedInventory',jsonb_build_object('turnip-lv1',coalesce((actor->>'seeds')::int,0)));
  harvest:=coalesce(actor->'harvestInventory',jsonb_build_object('turnip',coalesce((actor->>'turnips')::int,0)));
  if action='hoe' then
    if (select tilled from farm_activity_private.plot_usage(me,null))>=farm_activity_private.plot_limit(actor) then
      raise exception 'พรวนดินได้สูงสุด % ช่องรวมทุกฟาร์ม',farm_activity_private.plot_limit(actor);
    end if;
    if coalesce((plot->>'tilled')::boolean,false) then raise exception 'Already tilled'; end if;
    if hoe not in ('stone','iron','diamond') or not coalesce(actor->'hoeInventory','["stone"]'::jsonb) ? hoe then raise exception 'Hoe unavailable'; end if;
    capacity:=case hoe when 'stone' then 25 when 'iron' then 100 else 500 end;
    charges:=coalesce((actor->'hoeCharges'->>hoe)::int,case when coalesce(actor->>'hoeId','stone')=hoe then coalesce((actor->>'hoeUses')::int,capacity) else capacity end);
    if charges<1 then raise exception 'Hoe exhausted'; end if;
    actor:=jsonb_set(actor,'{hoeCharges}',coalesce(actor->'hoeCharges','{}'::jsonb)||jsonb_build_object(hoe,charges-1));
    if coalesce(actor->>'hoeId','stone')=hoe then actor:=actor||jsonb_build_object('hoeUses',charges-1); end if;
    plot:=jsonb_build_object('col',tile_col,'row',tile_row,'tilled',true,'tilledBy',me::text,'wateredAt',null,'plantedAt',null,'cropId',null,'cropLevel',null);
  elsif action='seed' then
    if not coalesce((plot->>'tilled')::boolean,false) or plot->>'plantedAt' is not null then raise exception 'Till empty soil first'; end if;
    if seed is null or seed !~ '^(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$' then raise exception 'Invalid seed'; end if;
    crop:=split_part(seed,'-',1); lvl:=right(seed,1)::int;
    qty:=coalesce((seeds->>seed)::int,0); if qty<1 then raise exception 'No seeds'; end if;
    if (select planted from farm_activity_private.plot_usage(me,null))>=farm_activity_private.plot_limit(actor) then
      raise exception 'ปลูกได้สูงสุด % ต้นรวมทุกฟาร์ม',farm_activity_private.plot_limit(actor);
    end if;
    seeds:=jsonb_set(seeds,array[seed],to_jsonb(qty-1));
    plot:=plot||jsonb_build_object('plantedAt',stamp,'wateredAt',case when mod(stamp,3600000)>=900000 and mod(stamp,3600000)<1500000 then stamp else null end,'growthRate',1 + coalesce(public.coop_growth_percent(target),0)/100.0,'cropId',crop,'cropLevel',lvl,'plantedBy',me::text);
  elsif action='water' then
    if me<>target and coalesce(plot->>'plantedBy',target::text)<>me::text then
      raise exception 'รดน้ำได้เฉพาะพืชที่ปลูกเอง';
    end if;
    if plot->>'plantedAt' is null or plot->>'wateredAt' is not null then raise exception 'Cannot water'; end if;
    plot:=plot||jsonb_build_object('wateredAt',stamp,'growthRate',1 + coalesce(public.coop_growth_percent(target),0) / 100.0);
  else
    if action='harvest' and me<>target and coalesce(plot->>'plantedBy',target::text)<>me::text then raise exception 'Only the planter or owner can harvest'; end if;
    if action='steal' then
      if coalesce(plot->>'plantedBy',target::text)=me::text then raise exception 'Use harvest instead'; end if;
      if seed is null or seed not in ('turnip','potato','carrot','tomato','pumpkin') or plot->>'cropId' is distinct from seed then raise exception 'Wrong crop thief'; end if;
      if coalesce((harvest->>('crop-thief-'||seed))::int,0)<1 then raise exception 'Crop thief item required'; end if;
      harvest:=jsonb_set(harvest,array['crop-thief-'||seed],to_jsonb((harvest->>('crop-thief-'||seed))::int-1));
    end if;
    crop:=plot->>'cropId'; lvl:=(plot->>'cropLevel')::int;
    if crop is null or lvl is null or plot->>'wateredAt' is null then raise exception 'Not ready'; end if;
    select growth_minutes,yield_multiplier into duration,qty from public.crop_level_settings where crop_id=crop and level=lvl;
    if duration is null or public.farm_growth_clock(stamp)-public.farm_growth_clock((plot->>'wateredAt')::bigint) < duration*60000/coalesce((plot->>'growthRate')::numeric,1) then raise exception 'Not ready'; end if;
    if action='steal' or coalesce(plot->>'plantedBy',target::text)=me::text then
      harvest:=jsonb_set(harvest,array[crop],to_jsonb(coalesce((harvest->>crop)::int,0)+greatest(1,qty)));
    end if;
    plot:=null;
  end if;
  select coalesce(jsonb_agg(value),'[]'::jsonb) into plots from jsonb_array_elements(plots)
    where not ((value->>'col')::int=tile_col and (value->>'row')::int=tile_row);
  if plot is not null then plots:=plots||jsonb_build_array(plot); end if;
  actor:=actor||jsonb_build_object('seedInventory',seeds,'harvestInventory',harvest,'seeds',coalesce((seeds->>'turnip-lv1')::int,0),'turnips',coalesce((harvest->>'turnip')::int,0),'saveSource','coop');
  if me=target then actor:=actor||jsonb_build_object('plots',plots);
    update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;
  else
    farm:=farm||jsonb_build_object('plots',plots,'saveSource','coop');
    update public.farms set snapshot=farm,updated_at=now() where owner_id=target returning snapshot into farm;
    update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;
  end if;
  return jsonb_build_object('actor',actor,'plotRevision',coalesce((case when me=target then actor else farm end->>'plotRevision')::bigint,0),'plots',plots,'quota',
      case when action in ('hoe','seed') then farm_activity_private.quota_for(me,target,actor) else null end);
end; $function$
;
CREATE OR REPLACE FUNCTION public.coop_water_batch(target uuid, p_tiles jsonb, p_reset_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      or (col between -8 and 2 and col not in (-5,-1) and row_no between 9 and 21 and row_no<>15)
      or (col between 17 and 19 and row_no between 10 and 12))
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
    update public.farms set snapshot=farm,updated_at=now() where owner_id=target returning snapshot into farm;
  end if;
  return jsonb_build_object('plotRevision',coalesce((farm->>'plotRevision')::bigint,0),'plots',plots,'watered',watered,'skipped',skipped);
end $function$
;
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
;