create function public.farm_leaderboard()
returns table(username text, gold numeric, crop_value numeric, total numeric)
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
      coalesce(projected.value,0) as crop_value
    from public.farms f
    join public.profiles p on p.id=f.owner_id
    left join projected on projected.planter=f.owner_id::text
    where auth.uid() is not null and not p.is_admin
  )
  select username,gold,crop_value,gold+crop_value as total
  from standings order by total desc,username limit 50;
$$;
revoke all on function public.farm_leaderboard() from public,anon;
grant execute on function public.farm_leaderboard() to authenticated;

create function public.notify_farm_leaderboard() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if tg_table_name = 'farms' and tg_op = 'UPDATE' then
    if old.snapshot->'gold' is not distinct from new.snapshot->'gold' and
       old.snapshot->'plots' is not distinct from new.snapshot->'plots' then return null; end if;
  end if;
  perform realtime.send('{}'::jsonb,'changed','farm-leaderboard',false);
  return null;
end $$;
revoke all on function public.notify_farm_leaderboard() from public,anon,authenticated;
create trigger farm_leaderboard_changed after insert or update or delete on public.farms
for each row execute function public.notify_farm_leaderboard();
create trigger farm_leaderboard_prices after insert or update or delete on public.crop_level_settings
for each statement execute function public.notify_farm_leaderboard();

alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland))$');
insert into public.farm_upgrade_settings(key,price) values
  ('character-owner-monk',25000),('character-owner-volt',25000),('character-owner-woodland',25000)
on conflict do nothing;
update public.farm_characters set selected='gardener-man'
where selected in ('owner-trail','owner-forge','owner-orchard','owner-amber','owner-ring');
do $migration$
declare def text; patched text;
begin
  def:=pg_get_functiondef('public.farm_choose_character(text)'::regprocedure);
  patched:=replace(def,$old$'owner-trail','owner-forge','owner-orchard','owner-amber','owner-ring'$old$,
    $new$'owner-monk','owner-volt','owner-woodland'$new$);
  if def=patched then raise exception 'Missing retired character whitelist'; end if;
  execute patched;
end $migration$;
