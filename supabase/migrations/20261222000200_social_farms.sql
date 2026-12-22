create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  unique(sender_id,recipient_id), check(sender_id <> recipient_id)
);
create or replace function public.create_game_profile() returns trigger language plpgsql security definer set search_path = '' as $$
declare handle text;
begin
  handle := split_part(new.email, '@', 1);
  if handle !~ '^[a-z0-9_]{3,20}$' then return new; end if;
  insert into public.profiles(id,username) values(new.id,handle) on conflict(id) do nothing;
  return new;
end; $$;
drop trigger if exists create_game_profile_after_signup on auth.users;
create trigger create_game_profile_after_signup after insert on auth.users for each row execute function public.create_game_profile();
alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
revoke all on public.profiles,public.friend_requests from anon,authenticated;
grant select on public.profiles to authenticated;
grant select,insert,update on public.friend_requests to authenticated;
create policy "Signed-in users can find usernames" on public.profiles for select to authenticated using (true);
create policy "Users can read their friend requests" on public.friend_requests for select to authenticated using ((select auth.uid()) in (sender_id,recipient_id));
create policy "Users can send friend requests" on public.friend_requests for insert to authenticated with check ((select auth.uid())=sender_id and status='pending');
create policy "Recipients can accept requests" on public.friend_requests for update to authenticated using ((select auth.uid())=recipient_id and status='pending') with check ((select auth.uid())=recipient_id and status='accepted');
create policy "Friends can visit farms" on public.farms for select to authenticated using (
  owner_id=(select auth.uid()) or exists (
    select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=(select auth.uid()) and f.recipient_id=farms.owner_id) or (f.recipient_id=(select auth.uid()) and f.sender_id=farms.owner_id))
  )
);
