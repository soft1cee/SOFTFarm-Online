create table if not exists public.animal_settings (
  animal_id text primary key check (animal_id in ('chicken','pig','cow')),
  price integer not null check (price >= 0),
  production_minutes numeric(8,2) not null check (production_minutes > 0),
  sell_price integer not null check (sell_price >= 0),
  updated_at timestamptz not null default now()
);

insert into public.animal_settings(animal_id,price,production_minutes,sell_price) values
 ('chicken',100,0.5,25),('pig',300,0.5,80),('cow',180,0.5,45)
on conflict (animal_id) do nothing;

alter table public.animal_settings enable row level security;
drop policy if exists "Authenticated users can read animal settings" on public.animal_settings;
create policy "Authenticated users can read animal settings" on public.animal_settings for select to authenticated using (true);
drop policy if exists "Admins can manage animal settings" on public.animal_settings;
create policy "Admins can manage animal settings" on public.animal_settings for all to authenticated using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_admin=true)) with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_admin=true));
grant select,insert,update,delete on public.animal_settings to authenticated;
