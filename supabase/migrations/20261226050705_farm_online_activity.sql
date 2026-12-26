-- Server-authoritative online sessions. Heartbeats never enter the Realtime publication.
-- Only actual account-level status transitions create a Realtime-visible event.
create schema if not exists farm_activity_private;
revoke all on schema farm_activity_private from public, anon, authenticated;

create table farm_activity_private.sessions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  primary key (user_id, session_id)
);
create index farm_activity_sessions_expiry_idx on farm_activity_private.sessions(expires_at);
create table farm_activity_private.online_users (
  user_id uuid primary key,
  username text not null,
  online_since timestamptz not null
);
alter table farm_activity_private.sessions enable row level security;
alter table farm_activity_private.online_users enable row level security;
revoke all on all tables in schema farm_activity_private from public, anon, authenticated;

create table public.farm_online_events (
  id bigint generated always as identity primary key,
  player_id uuid not null,
  username text not null,
  event_type text not null check(event_type in ('online','offline')),
  reason text not null check(reason in ('connected','logout','timeout')),
  occurred_at timestamptz not null default clock_timestamp()
);
alter table public.farm_online_events enable row level security;
revoke all on public.farm_online_events from public, anon, authenticated;
grant select on public.farm_online_events to authenticated;
create policy "Only farm admins read online events" on public.farm_online_events
  for select to authenticated
  using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin));
alter publication supabase_realtime add table public.farm_online_events;

-- Callers hold a transaction-scoped lock for the account (not the entire roster).
create function farm_activity_private.remove_expired(p_user uuid, p_now timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare previous farm_activity_private.online_users%rowtype;
begin
  delete from farm_activity_private.sessions where user_id=p_user and expires_at<=p_now;
  if not exists(select 1 from farm_activity_private.sessions where user_id=p_user) then
    delete from farm_activity_private.online_users where user_id=p_user returning * into previous;
    if found then
      insert into public.farm_online_events(player_id,username,event_type,reason,occurred_at)
      values(previous.user_id,previous.username,'offline','timeout',p_now);
    end if;
  end if;
end;
$$;

create function public.farm_online_touch(p_session uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  name text;
  stamp timestamptz;
begin
  if me is null or p_session is null then raise exception 'Authenticated session required'; end if;
  select p.username into name from public.profiles p join auth.users u on u.id=p.id
  where p.id=me and (u.banned_until is null or u.banned_until<=clock_timestamp());
  if not found then raise exception 'Active profile required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
  stamp:=clock_timestamp();
  perform farm_activity_private.remove_expired(me,stamp);
  if not exists(select 1 from farm_activity_private.sessions where user_id=me and session_id=p_session)
    and (select count(*) from farm_activity_private.sessions where user_id=me)>=12 then
    raise exception 'Too many active sessions';
  end if;
  insert into farm_activity_private.sessions(user_id,session_id,expires_at)
  values(me,p_session,stamp+interval '90 seconds')
  on conflict(user_id,session_id) do update set expires_at=excluded.expires_at
    where farm_activity_private.sessions.expires_at < stamp+interval '80 seconds';
  insert into farm_activity_private.online_users(user_id,username,online_since)
  values(me,name,stamp) on conflict(user_id) do nothing;
  if found then
    insert into public.farm_online_events(player_id,username,event_type,reason,occurred_at)
    values(me,name,'online','connected',stamp);
  end if;
end;
$$;

create function public.farm_online_leave(p_session uuid)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); stamp timestamptz; previous farm_activity_private.online_users%rowtype;
begin
  if me is null or p_session is null then raise exception 'Authenticated session required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
  stamp:=clock_timestamp();
  perform farm_activity_private.remove_expired(me,stamp);
  delete from farm_activity_private.sessions where user_id=me and session_id=p_session;
  if found and not exists(select 1 from farm_activity_private.sessions where user_id=me) then
    delete from farm_activity_private.online_users where user_id=me returning * into previous;
    if found then
      insert into public.farm_online_events(player_id,username,event_type,reason,occurred_at)
      values(me,previous.username,'offline','logout',stamp);
    end if;
  end if;
end;
$$;

create function public.farm_online_snapshot()
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform public.require_farm_admin();
  return jsonb_build_object(
    'online',coalesce((select jsonb_agg(to_jsonb(x) order by x.username) from (
      select o.user_id as id,p.username,o.online_since,p.is_admin
      from farm_activity_private.online_users o join public.profiles p on p.id=o.user_id
      where exists(select 1 from farm_activity_private.sessions s where s.user_id=o.user_id and s.expires_at>clock_timestamp())
    ) x),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
      select id,player_id,username,event_type,reason,occurred_at
      from public.farm_online_events order by id desc limit 100
    ) x),'[]'::jsonb)
  );
end;
$$;

create function farm_activity_private.expire_sessions()
returns void language plpgsql security definer set search_path='' as $$
declare candidate uuid;
begin
  for candidate in
    select user_id from farm_activity_private.sessions where expires_at<=clock_timestamp()
    union
    select o.user_id from farm_activity_private.online_users o
    where not exists(select 1 from farm_activity_private.sessions s where s.user_id=o.user_id)
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(candidate::text,0));
    perform farm_activity_private.remove_expired(candidate,clock_timestamp());
  end loop;
end;
$$;

revoke all on all functions in schema farm_activity_private from public, anon, authenticated;
revoke all on function public.farm_online_touch(uuid),public.farm_online_leave(uuid),public.farm_online_snapshot() from public, anon, authenticated;
grant execute on function public.farm_online_touch(uuid),public.farm_online_leave(uuid),public.farm_online_snapshot() to authenticated;

-- Browser/tab loss has no guaranteed close event; expire leases server-side even when no admin is online.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('farm-online-expire','30 seconds','select farm_activity_private.expire_sessions()');
select cron.schedule('farm-online-cron-cleanup','17 3 * * *',$cleanup$
  delete from cron.job_run_details
  where jobid in (select jobid from cron.job where jobname in ('farm-online-expire','farm-online-cron-cleanup'))
    and end_time<now()-interval '7 days'
$cleanup$);
