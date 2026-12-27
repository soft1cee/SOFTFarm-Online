-- Player feedback is isolated from farm saves and is never broadcast.
create table public.player_feedback (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  category text not null check (category in ('bug','idea')),
  title text not null check (char_length(btrim(title)) between 3 and 100 and char_length(title)<=100),
  details text not null check (char_length(btrim(details)) between 5 and 1000 and char_length(details)<=1000),
  status text not null default 'new' check (status in ('new','in_progress','done')),
  created_at timestamptz not null default now()
);
create index player_feedback_player_time on public.player_feedback(player_id,created_at desc);
create index player_feedback_time on public.player_feedback(created_at desc,id desc);
alter table public.player_feedback enable row level security;
revoke all on public.player_feedback from public,anon,authenticated;
grant select on public.player_feedback to authenticated;
grant insert(category,title,details) on public.player_feedback to authenticated;
grant update(status) on public.player_feedback to authenticated;
create policy feedback_read on public.player_feedback for select to authenticated using (
  player_id=(select auth.uid()) or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin)
);
create policy feedback_submit on public.player_feedback for insert to authenticated with check (player_id=(select auth.uid()));
create policy feedback_review on public.player_feedback for update to authenticated using (
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin)
) with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin));

create function farm_activity_private.limit_player_feedback() returns trigger language plpgsql
set search_path='' as $$
begin
  if new.player_id is distinct from auth.uid() then
    raise exception 'Feedback authentication required' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.player_id::text,7143));
  if exists(select 1 from public.player_feedback where player_id=new.player_id and created_at>=now()-interval '30 seconds')
    or (select count(*) from public.player_feedback where player_id=new.player_id and created_at>=now()-interval '24 hours')>=8 then
    raise exception 'Feedback rate limit' using errcode='P0001';
  end if;
  return new;
end;
$$;
revoke all on function farm_activity_private.limit_player_feedback() from public,anon,authenticated;
create trigger player_feedback_limit before insert on public.player_feedback for each row execute function farm_activity_private.limit_player_feedback();
