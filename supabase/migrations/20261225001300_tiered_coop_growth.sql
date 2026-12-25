create function public.coop_growth_percent(target uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(case when players >= 4 then 25 when players >= 2 then 20 else 0 end),0)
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
revoke all on function public.coop_growth_percent(uuid) from public,anon;
grant execute on function public.coop_growth_percent(uuid) to authenticated;

-- Older clients have a hard-coded 30% badge. Never show it for new tiers.
create or replace function public.coop_growth_bonus(target uuid) returns boolean
language sql stable security invoker set search_path = ''
as $$ select coalesce(public.coop_growth_percent(target),0) = 30 $$;

do $migration$
declare
  def text := pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  changed text;
begin
  changed := replace(def, 'case when public.coop_growth_bonus(target) then 1.3 else 1 end',
                          '1 + coalesce(public.coop_growth_percent(target),0) / 100.0');
  if changed=def then raise exception 'Missing watering multiplier'; end if;
  execute changed;
end
$migration$;