create or replace function public.farm_observe(target uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not public.farm_is_staff() then perform public.require_farm_admin(); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.username,'online',presence.online,
      'x',o.x,'y',o.y,
      'gold',case when target is not null then f.snapshot->'gold' end,
      'items',case when target is not null then f.snapshot->'harvestInventory' end,
      'seeds',case when target is not null then f.snapshot->'seedInventory' end,
      'hoes',case when target is not null then f.snapshot->'hoeCharges' end,
      'outfit',case when target is not null then c.selected end,
      'plots',case when target is not null and presence.online then map.snapshot->'plots' end
    ) order by p.username)
    from public.profiles p
    join public.farms f on f.owner_id=p.id
    left join public.farm_presence o on o.player_id=p.id
    left join public.farms map on map.owner_id=o.map_owner
    left join public.farm_characters c on c.owner_id=p.id
    cross join lateral (
      select coalesce(o.seen_at>clock_timestamp()-interval '45 seconds',false) as online
    ) presence
    where not p.is_admin
      and not exists(select 1 from public.farm_staff s where s.player_id=p.id)
      and ((target is null and presence.online) or p.id=target)
  ),'[]'::jsonb);
end $$;
