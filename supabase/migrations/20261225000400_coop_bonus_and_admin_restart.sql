create function public.coop_growth_bonus(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((
  select (case when r.opened_at > now()-interval '25 seconds' then 1 else 0 end) + count(m.member_id) >= 2
  from public.coop_rooms r left join public.coop_members m
    on m.owner_id=r.owner_id and m.seen_at > now()-interval '25 seconds'
  where r.owner_id=target and (auth.uid()=target or exists(
    select 1 from public.coop_members self where self.owner_id=target and self.member_id=auth.uid() and self.seen_at>now()-interval '25 seconds'))
  group by r.opened_at
 ),false);
$$;
revoke all on function public.coop_growth_bonus(uuid) from public,anon;
grant execute on function public.coop_growth_bonus(uuid) to authenticated;

create function public.admin_restart_farm(target uuid, delete_account boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.require_farm_admin();
 if target is null or exists(select 1 from public.profiles where id=target and is_admin)
 or not exists(select 1 from public.profiles where id=target) then raise exception 'Invalid player account'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,0));
 if delete_account then
   delete from auth.users where id=target;
 else
   delete from public.coop_rooms where owner_id=target;
   delete from public.coop_members where member_id=target;
   delete from public.farm_characters where owner_id=target;
   delete from public.farms where owner_id=target;
   insert into public.farms(owner_id) values(target);
   update public.farms set snapshot=snapshot||jsonb_build_object('resetToken',gen_random_uuid()::text,'saveSource','admin-reset') where owner_id=target;
 end if;
end $$;
revoke all on function public.admin_restart_farm(uuid,boolean) from public,anon;
grant execute on function public.admin_restart_farm(uuid,boolean) to authenticated;

do $migration$
declare def text; updated text;
begin
 def:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
 updated:=replace(def,$$jsonb_build_object('wateredAt',stamp)$$,$$jsonb_build_object('wateredAt',stamp,'growthRate',case when public.coop_growth_bonus(target) then 1.2 else 1 end)$$);
 if updated=def then raise exception 'Missing watering branch'; end if;
 def:=updated;
 updated:=replace(def,$$< duration*60000$$,$$< duration*60000/coalesce((plot->>'growthRate')::numeric,1)$$);
 if updated=def then raise exception 'Missing harvest timing'; end if;
 execute updated;
 def:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
 updated:=replace(def,$$select snapshot into old_state from public.farms where owner_id=me for update;$$,$$
 select snapshot into old_state from public.farms where owner_id=me for update;
 if old_state->>'resetToken' is distinct from state->>'resetToken' then
   raise exception 'Farm reset. Reload required.';
 end if;$$);
 if updated=def then raise exception 'Missing autosave validation'; end if;
 execute updated;
end $migration$;
