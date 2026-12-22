alter table public.profiles add column if not exists is_admin boolean not null default false;

create table if not exists public.crop_settings (
  crop_id text primary key check (crop_id in ('turnip','carrot','potato','tomato','pumpkin')),
  seed_price integer not null check (seed_price >= 0),
  sell_price integer not null check (sell_price >= 0),
  growth_minutes numeric(8,2) not null check (growth_minutes > 0),
  yield_multiplier numeric(6,2) not null check (yield_multiplier > 0),
  updated_at timestamptz not null default now()
);

insert into public.crop_settings(crop_id,seed_price,sell_price,growth_minutes,yield_multiplier) values
  ('turnip',10,18,1.50,1), ('carrot',18,30,2.00,1), ('potato',28,48,3.00,1),
  ('tomato',42,72,4.00,1), ('pumpkin',65,110,6.00,1)
on conflict(crop_id) do nothing;

alter table public.crop_settings enable row level security;
revoke all on public.crop_settings from anon, authenticated;
grant select on public.crop_settings to authenticated;
grant insert, update on public.crop_settings to authenticated;
drop policy if exists "Players can read crop settings" on public.crop_settings;
create policy "Players can read crop settings" on public.crop_settings
  for select to authenticated using (true);
drop policy if exists "Admins can manage crop settings" on public.crop_settings;
create policy "Admins can manage crop settings" on public.crop_settings
  for all to authenticated
  using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin))
  with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin));

create or replace function public.admin_adjust_player_gold(target_username text, gold_delta integer)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_id uuid;
  new_gold bigint;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin
  ) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if gold_delta=0 then raise exception 'Gold adjustment cannot be zero'; end if;
  select p.id into target_id from public.profiles p where p.username=lower(trim(target_username));
  if target_id is null then raise exception 'Player not found'; end if;

  insert into public.farms(owner_id) values(target_id) on conflict(owner_id) do nothing;
  update public.farms f
  set snapshot=jsonb_set(f.snapshot,'{gold}',to_jsonb(greatest(0::bigint,coalesce((f.snapshot->>'gold')::bigint,0)+gold_delta)),true),
      updated_at=now()
  where f.owner_id=target_id
  returning (f.snapshot->>'gold')::bigint into new_gold;
  return new_gold;
end;
$$;
revoke all on function public.admin_adjust_player_gold(text,integer) from public, anon;
grant execute on function public.admin_adjust_player_gold(text,integer) to authenticated;

do $$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crop_settings') then
    alter publication supabase_realtime add table public.crop_settings;
  end if;
end $$;
