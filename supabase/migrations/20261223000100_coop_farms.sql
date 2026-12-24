create table public.coop_rooms (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  allowed_tools text[] not null default array['hoe','seed','water'],
  opened_at timestamptz not null default now()
);
create table public.coop_commands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.coop_rooms(owner_id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('hoe','seed','water','harvest')),
  col integer not null,
  row integer not null,
  seed_id text,
  created_at timestamptz not null default now()
);
create table public.coop_members (
  owner_id uuid not null references public.coop_rooms(owner_id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key(owner_id,member_id)
);
create or replace function public.coop_touch() returns void language sql security definer set search_path='' as $$
  update public.coop_rooms set opened_at=now() where owner_id=auth.uid();
$$;
revoke all on function public.coop_touch() from public,anon;
grant execute on function public.coop_touch() to authenticated;
alter table public.coop_members enable row level security;
revoke all on public.coop_members from anon,authenticated;
create or replace function public.coop_join(target uuid) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
  if me is null or me=target then raise exception 'Invalid user'; end if;
  perform 1 from public.coop_rooms where owner_id=target and opened_at>now()-interval '30 seconds' for update;
  if not found then raise exception 'Room closed'; end if;
  if not exists(select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))) then raise exception 'Friends only'; end if;
  delete from public.coop_members where owner_id=target and seen_at<now()-interval '30 seconds';
  if not exists(select 1 from public.coop_members where owner_id=target and member_id=me)
    and (select count(*) from public.coop_members where owner_id=target)>=3 then raise exception 'Room full'; end if;
  insert into public.coop_members(owner_id,member_id) values(target,me)
    on conflict(owner_id,member_id) do update set seen_at=now();
end; $$;
create or replace function public.coop_leave(target uuid) returns void language sql security definer set search_path='' as $$
  delete from public.coop_members where owner_id=target and member_id=auth.uid();
$$;
revoke all on function public.coop_join(uuid),public.coop_leave(uuid) from public,anon;
grant execute on function public.coop_join(uuid),public.coop_leave(uuid) to authenticated;
alter table public.coop_rooms enable row level security;
alter table public.coop_commands enable row level security;
revoke all on public.coop_rooms, public.coop_commands from anon, authenticated;
grant select, insert, update, delete on public.coop_rooms to authenticated;
grant select, delete on public.coop_commands to authenticated;
create policy room_read on public.coop_rooms for select to authenticated using (
  owner_id=(select auth.uid()) or exists(select 1 from public.friend_requests f where f.status='accepted' and
  ((f.sender_id=(select auth.uid()) and f.recipient_id=owner_id) or (f.recipient_id=(select auth.uid()) and f.sender_id=owner_id)))
);
create policy room_owner on public.coop_rooms for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy command_owner on public.coop_commands for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create or replace function public.coop_request(target uuid, action text, tile_col integer, tile_row integer, seed text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); permitted text[];
begin
  if me is null or me=target then raise exception 'Invalid user'; end if;
  select allowed_tools into permitted from public.coop_rooms where owner_id=target;
  if permitted is null or not(action=any(permitted)) then raise exception 'Action not allowed'; end if;
  if not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds') then raise exception 'Join room first'; end if;
  if not exists(select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))) then raise exception 'Friends only'; end if;
  if tile_col not between 4 and 16 or tile_row not between 10 and 20 or tile_col=10 or tile_row in (13,17)
    or action not in ('hoe','seed','water','harvest') then raise exception 'Invalid action'; end if;
  insert into public.coop_commands(owner_id,sender_id,tool,col,row,seed_id) values(target,me,action,tile_col,tile_row,seed);
end; $$;
revoke all on function public.coop_request(uuid,text,integer,integer,text) from public,anon;
grant execute on function public.coop_request(uuid,text,integer,integer,text) to authenticated;
do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='farms') then
    alter publication supabase_realtime add table public.farms;
  end if;
end $$;
