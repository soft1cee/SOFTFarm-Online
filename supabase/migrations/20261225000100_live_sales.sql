create table if not exists public.item_sale_settings (
  item_id text primary key,
  enabled boolean not null default true
);
alter table public.item_sale_settings enable row level security;
revoke all on public.item_sale_settings from anon, authenticated;
grant select, insert, update on public.item_sale_settings to authenticated;
create policy "Read item sales" on public.item_sale_settings for select to authenticated using (true);
create policy "Admin manages item sales" on public.item_sale_settings for all to authenticated
 using (exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin))
 with check (exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin));
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='friend_requests') then
  alter publication supabase_realtime add table public.friend_requests;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='item_sale_settings') then
  alter publication supabase_realtime add table public.item_sale_settings;
 end if;
end $$;
