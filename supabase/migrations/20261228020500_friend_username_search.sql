create schema if not exists farm_social_private;
revoke all on schema farm_social_private from public, anon, authenticated;
grant usage on schema farm_social_private to authenticated;

-- The privileged lookup is private, bounded and returns usernames only.
-- The public API wrapper runs with caller privileges.
create or replace function farm_social_private.search_friend_usernames(p_query text)
returns table(username text)
language sql stable security definer set search_path='' as $$
  with input as (select lower(btrim(p_query)) as q,auth.uid() as me)
  select p.username from public.profiles p
  join auth.users u on u.id=p.id
  cross join input i
  where i.q ~ '^[a-z0-9_]{3,20}$'
    and i.me is not null and p.id<>i.me
    and exists(select 1 from auth.users caller join public.profiles own on own.id=caller.id
      where caller.id=i.me and (caller.banned_until is null or caller.banned_until<=now()))
    and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from public.farm_removed_accounts r where r.user_id=p.id)
    and not exists(select 1 from public.farm_removed_accounts r where r.user_id=i.me)
    and strpos(p.username,i.q)>0
  order by (strpos(p.username,i.q)=1) desc,p.username
  limit 8
$$;
revoke all on function farm_social_private.search_friend_usernames(text) from public, anon, authenticated;
grant execute on function farm_social_private.search_friend_usernames(text) to authenticated;

create or replace function public.farm_search_friend_usernames(p_query text)
returns table(username text)
language sql stable security invoker set search_path='' as $$
  select s.username from farm_social_private.search_friend_usernames(p_query) s
$$;
revoke all on function public.farm_search_friend_usernames(text) from public, anon, authenticated;
grant execute on function public.farm_search_friend_usernames(text) to authenticated;
