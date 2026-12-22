create table if not exists public.crop_level_settings (
  crop_id text not null check (crop_id in ('turnip','carrot','potato','tomato','pumpkin')),
  level smallint not null check (level between 1 and 5),
  seed_price integer not null check (seed_price >= 0),
  sell_price integer not null check (sell_price >= 0),
  growth_minutes numeric(8,2) not null check (growth_minutes > 0),
  yield_multiplier numeric(6,2) not null check (yield_multiplier > 0),
  updated_at timestamptz not null default now(),
  primary key (crop_id, level)
);

insert into public.crop_level_settings(crop_id,level,seed_price,sell_price,growth_minutes,yield_multiplier)
select c.crop_id, levels.level,
       c.seed_price * levels.level * levels.level,
       c.sell_price * levels.level,
       round(c.growth_minutes * (1::numeric - (levels.level - 1)::numeric * 0.12), 2),
       levels.level + 1
from public.crop_settings c
cross join generate_series(1,5) as levels(level)
on conflict (crop_id,level) do nothing;

alter table public.crop_level_settings enable row level security;
revoke all on public.crop_level_settings from anon, authenticated;
grant select, insert, update on public.crop_level_settings to authenticated;
drop policy if exists "Players can read crop level settings" on public.crop_level_settings;
create policy "Players can read crop level settings" on public.crop_level_settings
  for select to authenticated using (true);
drop policy if exists "Admins can manage crop level settings" on public.crop_level_settings;
create policy "Admins can manage crop level settings" on public.crop_level_settings
  for all to authenticated
  using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin))
  with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin));

alter publication supabase_realtime add table public.crop_level_settings;

create table if not exists public.hoe_settings (
  hoe_id text primary key check (hoe_id in ('stone','iron','diamond')),
  price integer not null check (price >= 0),
  updated_at timestamptz not null default now()
);
insert into public.hoe_settings(hoe_id,price) values ('stone',0),('iron',350),('diamond',1500)
on conflict (hoe_id) do nothing;
alter table public.hoe_settings enable row level security;
revoke all on public.hoe_settings from anon, authenticated;
grant select, insert, update on public.hoe_settings to authenticated;
drop policy if exists "Players can read hoe settings" on public.hoe_settings;
create policy "Players can read hoe settings" on public.hoe_settings
  for select to authenticated using (true);
drop policy if exists "Admins can manage hoe settings" on public.hoe_settings;
create policy "Admins can manage hoe settings" on public.hoe_settings
  for all to authenticated
  using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin))
  with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin));
alter publication supabase_realtime add table public.hoe_settings;
