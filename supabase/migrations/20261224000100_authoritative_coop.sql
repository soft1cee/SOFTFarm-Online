create or replace function public.save_game_farm(state jsonb, source text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); old_state jsonb;
begin
  if me is null or state->>'version' is distinct from '1' then raise exception 'Invalid save'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  select snapshot into old_state from public.farms where owner_id=me for update;
  if old_state is not null and exists(select 1 from public.coop_rooms where owner_id=me) then
    state:=jsonb_set(state,'{plots}',coalesce(old_state->'plots','[]'::jsonb));
  end if;
  state:=state||jsonb_build_object('saveSource',source);
  insert into public.farms(owner_id,snapshot,updated_at) values(me,state,now())
  on conflict(owner_id) do update set snapshot=excluded.snapshot,updated_at=excluded.updated_at;
end; $$;
revoke all on function public.save_game_farm(jsonb,text) from public,anon;
grant execute on function public.save_game_farm(jsonb,text) to authenticated;

create or replace function public.coop_act(target uuid, action text, tile_col integer, tile_row integer, seed text, hoe text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid(); actor jsonb; farm jsonb; plots jsonb; plot jsonb; permitted text[];
  crop text; lvl integer; qty integer; duration numeric; charges integer; capacity integer;
  seeds jsonb; harvest jsonb; stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
  if me is null or target is null then raise exception 'Sign in required'; end if;
  if tile_col not between 4 and 16 or tile_row not between 10 and 20 or tile_col=10 or tile_row in (13,17)
    or action not in ('hoe','seed','water','harvest') then raise exception 'Invalid action'; end if;
  select allowed_tools into permitted from public.coop_rooms where owner_id=target for share;
  if not found then raise exception 'Room closed'; end if;
  if me<>target and (not(action=any(permitted)) or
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
    if coalesce((plot->>'tilled')::boolean,false) then raise exception 'Already tilled'; end if;
    if hoe not in ('stone','iron','diamond') or not coalesce(actor->'hoeInventory','["stone"]'::jsonb) ? hoe then raise exception 'Hoe unavailable'; end if;
    capacity:=case hoe when 'stone' then 25 when 'iron' then 100 else 500 end;
    charges:=coalesce((actor->'hoeCharges'->>hoe)::int,case when coalesce(actor->>'hoeId','stone')=hoe then coalesce((actor->>'hoeUses')::int,capacity) else capacity end);
    if charges<1 then raise exception 'Hoe exhausted'; end if;
    actor:=jsonb_set(actor,'{hoeCharges}',coalesce(actor->'hoeCharges','{}'::jsonb)||jsonb_build_object(hoe,charges-1));
    if coalesce(actor->>'hoeId','stone')=hoe then actor:=actor||jsonb_build_object('hoeUses',charges-1); end if;
    plot:=jsonb_build_object('col',tile_col,'row',tile_row,'tilled',true,'wateredAt',null,'plantedAt',null,'cropId',null,'cropLevel',null);
  elsif action='seed' then
    if not coalesce((plot->>'tilled')::boolean,false) or plot->>'plantedAt' is not null then raise exception 'Till empty soil first'; end if;
    if seed is null or seed !~ '^(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$' then raise exception 'Invalid seed'; end if;
    crop:=split_part(seed,'-',1); lvl:=right(seed,1)::int;
    qty:=coalesce((seeds->>seed)::int,0); if qty<1 then raise exception 'No seeds'; end if;
    if (select count(*) from jsonb_array_elements(plots) p where p->>'plantedAt' is not null)>=18 then raise exception 'Crop limit reached'; end if;
    seeds:=jsonb_set(seeds,array[seed],to_jsonb(qty-1));
    plot:=plot||jsonb_build_object('plantedAt',stamp,'wateredAt',null,'cropId',crop,'cropLevel',lvl);
  elsif action='water' then
    if plot->>'plantedAt' is null or plot->>'wateredAt' is not null then raise exception 'Cannot water'; end if;
    plot:=plot||jsonb_build_object('wateredAt',stamp);
  else
    crop:=plot->>'cropId'; lvl:=(plot->>'cropLevel')::int;
    if crop is null or lvl is null or plot->>'wateredAt' is null then raise exception 'Not ready'; end if;
    select growth_minutes,yield_multiplier into duration,qty from public.crop_level_settings where crop_id=crop and level=lvl;
    if duration is null or stamp-(plot->>'wateredAt')::bigint < duration*60000 then raise exception 'Not ready'; end if;
    harvest:=jsonb_set(harvest,array[crop],to_jsonb(coalesce((harvest->>crop)::int,0)+greatest(1,qty)));
    plot:=null;
  end if;
  select coalesce(jsonb_agg(value),'[]'::jsonb) into plots from jsonb_array_elements(plots)
    where not ((value->>'col')::int=tile_col and (value->>'row')::int=tile_row);
  if plot is not null then plots:=plots||jsonb_build_array(plot); end if;
  actor:=actor||jsonb_build_object('seedInventory',seeds,'harvestInventory',harvest,'seeds',coalesce((seeds->>'turnip-lv1')::int,0),'turnips',coalesce((harvest->>'turnip')::int,0),'saveSource','coop');
  if me=target then actor:=actor||jsonb_build_object('plots',plots);
    update public.farms set snapshot=actor,updated_at=now() where owner_id=me;
  else
    farm:=farm||jsonb_build_object('plots',plots,'saveSource','coop');
    update public.farms set snapshot=farm,updated_at=now() where owner_id=target;
    update public.farms set snapshot=actor,updated_at=now() where owner_id=me;
  end if;
  return jsonb_build_object('actor',actor,'plots',plots);
end; $$;
revoke all on function public.coop_act(uuid,text,integer,integer,text,text) from public,anon;
grant execute on function public.coop_act(uuid,text,integer,integer,text,text) to authenticated;
