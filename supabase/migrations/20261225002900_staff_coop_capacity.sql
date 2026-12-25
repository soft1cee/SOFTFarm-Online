do $migration$
declare def text; changed text;
begin
  def:=pg_get_functiondef('public.coop_join(uuid)'::regprocedure);
  changed:=replace(def,
    $old$if not exists(select 1 from public.coop_members where owner_id=target and member_id=me)
    and (select count(*) from public.coop_members where owner_id=target)>=5$old$,
    $new$if not public.farm_is_staff()
    and not exists(select 1 from public.coop_members where owner_id=target and member_id=me)
    and (select count(*) from public.coop_members cm where cm.owner_id=target
         and not exists(select 1 from public.farm_staff s where s.player_id=cm.member_id))
      >= (case when exists(select 1 from public.farm_staff s where s.player_id=target) then 6 else 5 end)$new$);
  if changed=def then raise exception 'Missing co-op capacity check'; end if;
  execute changed;

  def:=pg_get_functiondef('public.coop_growth_percent(uuid)'::regprocedure);
  changed:=replace(def,
    $old$count(m.member_id) + case when r.opened_at > now()-interval '25 seconds' then 1 else 0 end$old$,
    $new$count(m.member_id) filter (where not exists(select 1 from public.farm_staff s where s.player_id=m.member_id))
      + case when r.opened_at > now()-interval '25 seconds'
        and not exists(select 1 from public.farm_staff s where s.player_id=target) then 1 else 0 end$new$);
  if changed=def then raise exception 'Missing co-op growth count'; end if;
  execute changed;
end $migration$;
