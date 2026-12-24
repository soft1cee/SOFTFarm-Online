create table public.farm_upgrade_settings (
  key text primary key check (key in ('house-2','house-3','house-4','house-5','crop-thief')),
  price integer not null check (price>=0)
);
insert into public.farm_upgrade_settings values
 ('house-2',1000),('house-3',5000),('house-4',15000),('house-5',50000),('crop-thief',500);
alter table public.farm_upgrade_settings enable row level security;
revoke all on public.farm_upgrade_settings from anon,authenticated;
grant select,update on public.farm_upgrade_settings to authenticated;
create policy upgrade_read on public.farm_upgrade_settings for select to authenticated using (true);
create policy upgrade_admin on public.farm_upgrade_settings for update to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin))
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin));

create or replace function public.farm_purchase_upgrade(kind text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb; lvl integer; cost integer; balance integer; inv jsonb;
begin
 if me is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text,0));
 select snapshot into state from public.farms where owner_id=me for update;
 if state is null then raise exception 'Farm missing'; end if;
 lvl:=coalesce((state->>'houseLevel')::int,1);
 balance:=coalesce((state->>'gold')::int,0);
 inv:=coalesce(state->'harvestInventory','{}'::jsonb);
 if kind='house' then
   if lvl>=5 then raise exception 'Maximum house level'; end if;
   select price into cost from public.farm_upgrade_settings where key='house-'||(lvl+1);
 elsif kind='crop-thief' then
   if lvl<2 then raise exception 'House level 2 required'; end if;
   select price into cost from public.farm_upgrade_settings where key='crop-thief';
 else raise exception 'Invalid purchase'; end if;
 if cost is null or balance<cost then raise exception 'Not enough gold'; end if;
 if kind='house' then state:=state||jsonb_build_object('houseLevel',lvl+1);
 else inv:=jsonb_set(inv,'{crop-thief}',to_jsonb(coalesce((inv->>'crop-thief')::int,0)+1));
   state:=state||jsonb_build_object('harvestInventory',inv);
 end if;
 state:=state||jsonb_build_object('gold',balance-cost,'saveSource','upgrade');
 update public.farms set snapshot=state,updated_at=now() where owner_id=me;
 return state;
end; $$;
revoke all on function public.farm_purchase_upgrade(text) from public,anon;
grant execute on function public.farm_purchase_upgrade(text) to authenticated;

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
  state:=state||jsonb_build_object('houseLevel',coalesce((old_state->>'houseLevel')::int,1));
  state:=jsonb_set(state,'{harvestInventory}',coalesce(state->'harvestInventory','{}'::jsonb)||jsonb_build_object('crop-thief',coalesce((old_state->'harvestInventory'->>'crop-thief')::int,0)));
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
      if coalesce((harvest->>'crop-thief')::int,0)<1 then raise exception 'Crop thief item required'; end if;
      harvest:=jsonb_set(harvest,'{crop-thief}',to_jsonb((harvest->>'crop-thief')::int-1));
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
