-- Batch the existing hoe/seed operation, keeping permission and resource checks.
-- A single authoritative write per affected farm and no per-tile realtime actions.
create or replace function farm_activity_private.plot_limit(state jsonb)
returns integer language sql immutable set search_path='' as $$
 select case state->>'houseLevel' when '2' then 24 when '3' then 30
  when '4' then 36 when '5' then 36 when '6' then 36 when '7' then 36
  when '8' then 36 when '9' then 36 when '10' then 36 else 18 end
$$;

create function public.coop_field_batch(target uuid,p_action text,p_tiles jsonb,p_seed text,p_hoe text,p_reset_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); actor jsonb; farm jsonb; plots jsonb; plot jsonb; v jsonb;
 col int; row_no int; seeds jsonb; qty int; crop text; lvl int; charges int; capacity int;
 used_count int; maximum int; reason text; stamp bigint;
 growth numeric; applied jsonb:='[]'; skipped jsonb:='[]'; seen jsonb:='{}'; address text;
begin
 if me is null or target is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
 then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_action is null or p_action not in ('hoe','seed') or jsonb_typeof(p_tiles) is distinct from 'array' then raise exception 'Invalid field batch'; end if;
 if jsonb_array_length(p_tiles)<1 or jsonb_array_length(p_tiles)>12 then raise exception 'Invalid batch size'; end if;
 for v in select value from jsonb_array_elements(p_tiles) loop
   if jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'col') is distinct from 'number'
     or jsonb_typeof(v->'row') is distinct from 'number' or v->>'col' !~ '^-?[0-9]{1,2}$' or v->>'row' !~ '^[0-9]{1,2}$'
     then raise exception 'Invalid field intent'; end if;
   col:=(v->>'col')::int;row_no:=(v->>'row')::int;
   if not ((col between 4 and 16 and col<>10 and row_no between 10 and 20 and row_no not in (13,17))
     or (col between -8 and 2 and col not in (-5,-1) and row_no between 9 and 21 and row_no<>15)
     or (col between 17 and 19 and row_no between 10 and 12)) then raise exception 'Invalid field tile';end if;
 end loop;
 perform 1 from public.coop_rooms where owner_id=target for share;
 if not found then raise exception 'Room closed';end if;
 if me<>target and (not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds')
 or (not farm_activity_private.can_walk() and not exists(select 1 from public.friend_requests f where f.status='accepted' and ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))))) then raise exception 'Action not allowed' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(me::text,target::text),0));
 if me<>target then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(greatest(me::text,target::text),0));end if;
 if me<>target and (not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds')
 or (not farm_activity_private.can_walk() and not exists(select 1 from public.friend_requests f where f.status='accepted' and ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))))) then raise exception 'Action not allowed' using errcode='42501';end if;
 select snapshot into actor from public.farms where owner_id=me for update;
 if actor is null then raise exception 'Player farm missing';end if;
 if actor->>'resetToken' is distinct from p_reset_token then raise exception 'Farm reset. Reload required.';end if;
 if me=target then farm:=actor;else select snapshot into farm from public.farms where owner_id=target for update;end if;
 if farm is null then raise exception 'Farm missing';end if;
 plots:=coalesce(farm->'plots','[]');
 seeds:=coalesce(actor->'seedInventory',jsonb_build_object('turnip-lv1',coalesce((actor->>'seeds')::int,0)));
 maximum:=farm_activity_private.plot_limit(actor);
 if p_action='hoe' then
   select tilled into used_count from farm_activity_private.plot_usage(me,null);
   if p_hoe is null or p_hoe not in ('stone','iron','diamond') or not coalesce(actor->'hoeInventory','["stone"]'::jsonb) ? p_hoe then raise exception 'Hoe unavailable';end if;
   capacity:=case p_hoe when 'stone' then 25 when 'iron' then 100 else 500 end;
   charges:=coalesce((actor->'hoeCharges'->>p_hoe)::int,case when coalesce(actor->>'hoeId','stone')=p_hoe then coalesce((actor->>'hoeUses')::int,capacity) else capacity end);
 else
   select planted into used_count from farm_activity_private.plot_usage(me,null);
   if p_seed is null or p_seed !~ '^(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$' then raise exception 'Invalid seed';end if;
   crop:=split_part(p_seed,'-',1);lvl:=right(p_seed,1)::int;
   qty:=coalesce((seeds->>p_seed)::int,0);
   growth:=1+coalesce(public.coop_growth_percent(target),0)/100.0;
 end if;
 stamp:=floor(extract(epoch from clock_timestamp())*1000);
 for v in select value from jsonb_array_elements(p_tiles) loop
  col:=(v->>'col')::int;row_no:=(v->>'row')::int;address:=col||','||row_no;
  if seen ? address then continue;end if;seen:=seen||jsonb_build_object(address,true);
  plot:=null;reason:=null;
  select value into plot from jsonb_array_elements(plots) where (value->>'col')::int=col and (value->>'row')::int=row_no limit 1;
  if p_action='hoe' then
   if coalesce((plot->>'tilled')::boolean,false) then reason:='already_tilled';
   elsif used_count>=maximum then reason:='quota';
   elsif charges<1 then reason:='no_charges';
   else
    charges:=charges-1;used_count:=used_count+1;
    plot:=jsonb_build_object('col',col,'row',row_no,'tilled',true,'tilledBy',me::text,'wateredAt',null,'plantedAt',null,'cropId',null,'cropLevel',null);
   end if;
  else
   if not coalesce((plot->>'tilled')::boolean,false) or plot->>'plantedAt' is not null then reason:='not_empty';
   elsif used_count>=maximum then reason:='quota';
   elsif qty<1 then reason:='no_seeds';
   else
    qty:=qty-1;used_count:=used_count+1;
    plot:=plot||jsonb_build_object('plantedAt',stamp,'wateredAt',case when mod(stamp,3600000)>=900000 and mod(stamp,3600000)<1500000 then stamp else null end,'growthRate',growth,'cropId',crop,'cropLevel',lvl,'plantedBy',me::text);
   end if;
  end if;
  if reason is not null then skipped:=skipped||jsonb_build_array(v||jsonb_build_object('reason',reason));continue;end if;
  select coalesce(jsonb_agg(value),'[]') into plots from jsonb_array_elements(plots) where not ((value->>'col')::int=col and (value->>'row')::int=row_no);
  plots:=plots||jsonb_build_array(plot);applied:=applied||jsonb_build_array(v);
 end loop;
 if jsonb_array_length(applied)>0 then
  if p_action='hoe' then
   actor:=jsonb_set(actor,'{hoeCharges}',coalesce(actor->'hoeCharges','{}')||jsonb_build_object(p_hoe,charges));
   if coalesce(actor->>'hoeId','stone')=p_hoe then actor:=actor||jsonb_build_object('hoeUses',charges);end if;
  else
   seeds:=jsonb_set(seeds,array[p_seed],to_jsonb(qty));
   actor:=actor||jsonb_build_object('seedInventory',seeds,'seeds',coalesce((seeds->>'turnip-lv1')::int,0));
  end if;
  actor:=(actor-'adminItem')||jsonb_build_object('saveSource','coop','adminRevision',coalesce((actor->>'adminRevision')::bigint,0)+1);
  if me=target then actor:=actor||jsonb_build_object('plots',plots);
   update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;
  else
   farm:=farm||jsonb_build_object('plots',plots,'saveSource','coop');
   update public.farms set snapshot=farm,updated_at=now() where owner_id=target returning snapshot into farm;
   update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;
  end if;
 end if;
 return jsonb_build_object('actor',actor,'plots',plots,'plotRevision',coalesce((case when me=target then actor else farm end->>'plotRevision')::bigint,0),
 'quota',farm_activity_private.quota_for(me,target,actor),'serverNow',floor(extract(epoch from clock_timestamp())*1000)::bigint,'applied',applied,'skipped',skipped);
end $$;
revoke all on function public.coop_field_batch(uuid,text,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.coop_field_batch(uuid,text,jsonb,text,text,text) to authenticated;
