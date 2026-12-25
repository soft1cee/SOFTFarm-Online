create or replace function public.coop_growth_percent(target uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(case when players >= 6 then 30 when players >= 4 then 25 when players >= 2 then 20 else 0 end),0)
  from (
    select count(m.member_id) + case when r.opened_at > now()-interval '25 seconds' then 1 else 0 end as players
    from public.coop_rooms r left join public.coop_members m
      on m.owner_id=r.owner_id and m.seen_at > now()-interval '25 seconds'
    where r.owner_id=target and (auth.uid()=target or exists(
      select 1 from public.coop_members self where self.owner_id=target
        and self.member_id=auth.uid() and self.seen_at>now()-interval '25 seconds'))
    group by r.opened_at
  ) attendance;
$$;
