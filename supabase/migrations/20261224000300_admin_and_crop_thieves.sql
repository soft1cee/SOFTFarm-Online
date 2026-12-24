alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
insert into public.farm_upgrade_settings(key,price)
 select 'crop-thief-'||crop,price from public.farm_upgrade_settings
 cross join unnest(array['turnip','potato','carrot','tomato','pumpkin']) crop where key='crop-thief';
delete from public.farm_upgrade_settings where key='crop-thief';
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check
 check (key in ('house-2','house-3','house-4','house-5','crop-thief-turnip','crop-thief-potato','crop-thief-carrot','crop-thief-tomato','crop-thief-pumpkin'));


-- Existing universal items become turnip thieves.
update public.farms set snapshot=jsonb_set(snapshot,'{harvestInventory}',
 (coalesce(snapshot->'harvestInventory','{}'::jsonb)-'crop-thief') ||
 jsonb_build_object('crop-thief-turnip',coalesce((snapshot->'harvestInventory'->>'crop-thief-turnip')::int,0)+coalesce((snapshot->'harvestInventory'->>'crop-thief')::int,0)))
 where snapshot->'harvestInventory' ? 'crop-thief';

create or replace function public.farm_purchase_crop_thief(crop text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; inv jsonb; cost integer; balance integer; item text:='crop-thief-'||crop;
begin
 if me is null or crop is null or crop not in ('turnip','potato','carrot','tomato','pumpkin') then raise exception 'Invalid purchase'; end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text,0));
 select snapshot into state from public.farms where owner_id=me for update;
 if state is null or coalesce((state->>'houseLevel')::int,1)<2 then raise exception 'House level 2 required'; end if;
 select price into cost from public.farm_upgrade_settings where key=item;
 balance:=coalesce((state->>'gold')::int,0);
 if cost is null or balance<cost then raise exception 'Not enough gold'; end if;
 inv:=coalesce(state->'harvestInventory','{}'::jsonb);
 inv:=jsonb_set(inv,array[item],to_jsonb(coalesce((inv->>item)::int,0)+1));
 state:=state||jsonb_build_object('gold',balance-cost,'harvestInventory',inv,'saveSource','upgrade');
 update public.farms set snapshot=state,updated_at=now() where owner_id=me;
 return state;
end; $$;
revoke all on function public.farm_purchase_crop_thief(text) from public,anon;
grant execute on function public.farm_purchase_crop_thief(text) to authenticated;

create or replace function public.save_game_farm(state jsonb, source text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); old_state jsonb; crop text;
begin
  if me is null or state->>'version' is distinct from '1' then raise exception 'Invalid save'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  select snapshot into old_state from public.farms where owner_id=me for update;
  if old_state is not null and exists(select 1 from public.coop_rooms where owner_id=me) then
    state:=jsonb_set(state,'{plots}',coalesce(old_state->'plots','[]'::jsonb));
  end if;
  state:=state||jsonb_build_object('houseLevel',coalesce((old_state->>'houseLevel')::int,1));
  foreach crop in array array['turnip','potato','carrot','tomato','pumpkin'] loop
    state:=jsonb_set(state,'{harvestInventory}',coalesce(state->'harvestInventory','{}'::jsonb)||jsonb_build_object('crop-thief-'||crop,coalesce((old_state->'harvestInventory'->>('crop-thief-'||crop))::int,0)));
  end loop;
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
    or action not in ('hoe','seed','water','harvest','steal') then raise exception 'Invalid action'; end if;
  select allowed_tools into permitted from public.coop_rooms where owner_id=target for share;
  if not found then raise exception 'Room closed'; end if;
  if me<>target and ((action<>'steal' and not(action=any(permitted))) or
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
    plot:=plot||jsonb_build_object('plantedAt',stamp,'wateredAt',null,'cropId',crop,'cropLevel',lvl,'plantedBy',me::text);
  elsif action='water' then
    if plot->>'plantedAt' is null or plot->>'wateredAt' is not null then raise exception 'Cannot water'; end if;
    plot:=plot||jsonb_build_object('wateredAt',stamp);
  else
    if action='harvest' and me<>target and coalesce(plot->>'plantedBy',target::text)<>me::text then raise exception 'Only the planter or owner can harvest'; end if;
    if action='steal' then
      if me=target or coalesce(plot->>'plantedBy',target::text)=me::text then raise exception 'Use harvest instead'; end if;
      if seed is null or seed not in ('turnip','potato','carrot','tomato','pumpkin') or plot->>'cropId' is distinct from seed then raise exception 'Wrong crop thief'; end if;
      if coalesce((harvest->>('crop-thief-'||seed))::int,0)<1 then raise exception 'Crop thief item required'; end if;
      harvest:=jsonb_set(harvest,array['crop-thief-'||seed],to_jsonb((harvest->>('crop-thief-'||seed))::int-1));
    end if;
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
create or replace function public.require_farm_admin() returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and is_admin) then
   raise exception 'Admin required';
 end if;
end; $$;
revoke all on function public.require_farm_admin() from public,anon,authenticated;

create or replace function public.admin_farm_dashboard(search text default '', start_at integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform public.require_farm_admin();
 select jsonb_build_object(
  'total',(select count(*) from public.profiles),
  'gold',(select coalesce(sum(coalesce((snapshot->>'gold')::bigint,0)),0) from public.farms),
  'levelled',(select count(*) from public.farms where coalesce((snapshot->>'level')::int,1)>1),
  'days',(select jsonb_agg(jsonb_build_object('day',d::date,'count',
    (select count(*) from public.profiles p where p.created_at>=d and p.created_at<d+interval '1 day')) order by d)
    from generate_series(date_trunc('day',now())-interval '6 days',date_trunc('day',now()),interval '1 day') d),
  'players',coalesce((select jsonb_agg(to_jsonb(x)) from (
    select p.id,p.username,p.created_at,u.banned_until,coalesce(f.snapshot,'{}'::jsonb) snapshot
    from public.profiles p join auth.users u on u.id=p.id left join public.farms f on f.owner_id=p.id
    where p.username ilike '%'||left(coalesce(search,''),40)||'%'
    order by p.username limit 50 offset greatest(0,least(coalesce(start_at,0),100000))
  ) x),'[]'::jsonb)
 ) into result;
 return result;
end; $$;
revoke all on function public.admin_farm_dashboard(text,integer) from public,anon;
grant execute on function public.admin_farm_dashboard(text,integer) to authenticated;

create or replace function public.admin_farm_account(target uuid, suspended boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.require_farm_admin();
 if target=auth.uid() or suspended is null then raise exception 'Invalid account'; end if;
 update auth.users set banned_until=case when suspended then now()+interval '100 years' else null end
 where id=target and exists(select 1 from public.profiles where id=target and not is_admin);
 if not found then raise exception 'Player not found or protected'; end if;
end; $$;
revoke all on function public.admin_farm_account(uuid,boolean) from public,anon;
grant execute on function public.admin_farm_account(uuid,boolean) to authenticated;

create or replace function public.admin_farm_item(target uuid, item text, quantity integer) returns void
language plpgsql security definer set search_path='' as $$
declare state jsonb; inv jsonb; id text; capacity integer; owned jsonb;
begin
 perform public.require_farm_admin();
 if quantity is null or quantity<0 or quantity>1000000 then raise exception 'Invalid quantity'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,0));
 select snapshot into state from public.farms where owner_id=target for update;
 if state is null then raise exception 'Farm missing'; end if;
 id:=split_part(item,':',2);
 if item ~ '^seed:(turnip|potato|carrot|tomato|pumpkin)-lv[1-5]$' then
   inv:=coalesce(state->'seedInventory',jsonb_build_object('turnip-lv1',coalesce((state->>'seeds')::int,0)));
   inv:=jsonb_set(inv,array[id],to_jsonb(quantity));
   state:=state||jsonb_build_object('seedInventory',inv,'seeds',coalesce((inv->>'turnip-lv1')::int,0));
 elsif item ~ '^item:(turnip|potato|carrot|tomato|pumpkin|egg|bacon|milk|chicken-feed|pig-feed|cow-feed|crop-thief-(turnip|potato|carrot|tomato|pumpkin))$' then
   inv:=coalesce(state->'harvestInventory',jsonb_build_object('turnip',coalesce((state->>'turnips')::int,0)));
   inv:=jsonb_set(inv,array[id],to_jsonb(quantity));
   state:=state||jsonb_build_object('harvestInventory',inv,'turnips',coalesce((inv->>'turnip')::int,0));
 elsif item ~ '^hoe:(stone|iron|diamond)$' then
   capacity:=case id when 'stone' then 25 when 'iron' then 100 else 500 end;
   if quantity>capacity then raise exception 'Hoe capacity exceeded'; end if;
   inv:=coalesce(state->'hoeCharges','{}'::jsonb)||jsonb_build_object(id,quantity);
   owned:=coalesce(state->'hoeInventory','["stone"]'::jsonb);
   if quantity>0 and not owned ? id then owned:=owned||jsonb_build_array(id); end if;
   state:=state||jsonb_build_object('hoeCharges',inv,'hoeInventory',owned);
   if coalesce(state->>'hoeId','stone')=id then state:=state||jsonb_build_object('hoeUses',quantity); end if;
 else raise exception 'Invalid item'; end if;
 state:=state||jsonb_build_object('saveSource','admin');
 update public.farms set snapshot=state,updated_at=now() where owner_id=target;
end; $$;
revoke all on function public.admin_farm_item(uuid,text,integer) from public,anon;
grant execute on function public.admin_farm_item(uuid,text,integer) to authenticated;
