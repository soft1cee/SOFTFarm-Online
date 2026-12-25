create function public.farm_asset_leaderboard()
returns table(username text, gold numeric, crop_value numeric, house_value numeric, pen_value numeric, total numeric)
language sql stable security definer set search_path=''
as $$
  with projected as (
    select coalesce(nullif(plot->>'plantedBy',''),f.owner_id::text) as planter,
           sum(greatest(1,round(level.yield_multiplier))*base.sell_price) as value
    from public.farms f
    cross join lateral jsonb_array_elements(case when jsonb_typeof(f.snapshot->'plots')='array' then f.snapshot->'plots' else '[]'::jsonb end) plot
    join public.crop_level_settings level on level.crop_id=plot->>'cropId' and level.level::text=plot->>'cropLevel'
    join public.crop_level_settings base on base.crop_id=level.crop_id and base.level=1
    where plot->>'plantedAt' ~ '^[0-9]{1,16}$'
      and (case when plot->>'wateredAt' ~ '^[0-9]{1,16}$' then
        (plot->>'wateredAt')::numeric + round(level.growth_minutes*60000) /
          (case when plot->>'growthRate' ~ '^1[.](2(5)?|3)0*$' then (plot->>'growthRate')::numeric else 1 end)
        > extract(epoch from now())*1000
        else plot->>'wateredAt' is null end)
    group by 1
  ), standings as (
    select p.username::text as username,
      case when f.snapshot->>'gold' ~ '^[0-9]{1,16}$' then (f.snapshot->>'gold')::numeric else 0 end as gold,
      coalesce(projected.value,0) as crop_value,
      coalesce((
        select sum(upgrade.price)
        from generate_series(2,5) stage(level)
        join public.farm_upgrade_settings upgrade on upgrade.key='house-'||stage.level
        where stage.level <= case when f.snapshot->>'houseLevel' ~ '^[1-5]$'
          then (f.snapshot->>'houseLevel')::integer else 1 end
      ),0)::numeric as house_value,
      (case when coalesce(f.snapshot->'animalZonesUnlocked'->>'chicken',f.snapshot->>'animalZoneUnlocked')='true' then 5000 else 0 end
        + case when f.snapshot->'animalZonesUnlocked'->>'pig'='true' then 20000 else 0 end
        + case when f.snapshot->'animalZonesUnlocked'->>'cow'='true' then 50000 else 0 end)::numeric as pen_value
    from public.farms f
    join public.profiles p on p.id=f.owner_id
    left join projected on projected.planter=f.owner_id::text
    where auth.uid() is not null and not p.is_admin
  )
  select username,gold,crop_value,house_value,pen_value,gold+crop_value+house_value+pen_value as total
  from standings order by total desc,username limit 5;
$$;
revoke all on function public.farm_asset_leaderboard() from public,anon;
grant execute on function public.farm_asset_leaderboard() to authenticated;

create or replace function public.notify_farm_leaderboard() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if tg_table_name='farms' and tg_op='UPDATE' then
    if old.snapshot->'gold' is not distinct from new.snapshot->'gold' and
       old.snapshot->'plots' is not distinct from new.snapshot->'plots' and
       old.snapshot->'houseLevel' is not distinct from new.snapshot->'houseLevel' and
       old.snapshot->'animalZonesUnlocked' is not distinct from new.snapshot->'animalZonesUnlocked' and
       old.snapshot->'animalZoneUnlocked' is not distinct from new.snapshot->'animalZoneUnlocked'
    then return null; end if;
  end if;
  perform realtime.send('{}'::jsonb,'changed','farm-leaderboard',false);
  return null;
end $$;
create trigger farm_leaderboard_house_prices after insert or update or delete on public.farm_upgrade_settings
for each statement execute function public.notify_farm_leaderboard();
