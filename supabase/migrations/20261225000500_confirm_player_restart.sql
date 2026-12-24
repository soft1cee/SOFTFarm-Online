create table public.farm_removed_accounts (
  user_id uuid primary key,
  removed_at timestamptz not null default now()
);
alter table public.farm_removed_accounts enable row level security;
revoke all on public.farm_removed_accounts from anon,authenticated;
grant select on public.farm_removed_accounts to authenticated;
create policy "Read own removal notice" on public.farm_removed_accounts
 for select to authenticated using (user_id=(select auth.uid()));
alter publication supabase_realtime add table public.farm_removed_accounts;

create function public.admin_confirm_restart_farm(target uuid, delete_account boolean, confirmed_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.require_farm_admin();
 if confirmed_name is null or not exists(
   select 1 from public.profiles where id=target and username=confirmed_name
 ) then raise exception 'Username does not match'; end if;
 perform public.admin_restart_farm(target,delete_account);
 if delete_account then
   insert into public.farm_removed_accounts(user_id) values(target);
 end if;
end $$;
revoke all on function public.admin_confirm_restart_farm(uuid,boolean,text) from public,anon;
grant execute on function public.admin_confirm_restart_farm(uuid,boolean,text) to authenticated;
revoke execute on function public.admin_restart_farm(uuid,boolean) from authenticated;
