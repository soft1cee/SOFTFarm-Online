create table if not exists public.farms (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  snapshot jsonb not null default '{"version":1,"gold":250,"level":1,"exp":0,"seeds":6,"turnips":0,"plots":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.farms enable row level security;
revoke all on table public.farms from anon, authenticated;
grant select, insert, update on table public.farms to authenticated;
create policy "Owners can read their farm" on public.farms for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can create their farm" on public.farms for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their farm" on public.farms for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
