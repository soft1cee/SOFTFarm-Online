do $migration$
declare
  def text;
  changed text;
begin
  -- Keep one place for the owner even while the farm is open offline.
  def := pg_get_functiondef('public.coop_join(uuid)'::regprocedure);
  changed := replace(def, $$where owner_id=target)>=3 then raise exception 'Room full'$$,
                          $$where owner_id=target)>=5 then raise exception 'Room full'$$);
  if def=changed then raise exception 'Missing room capacity check'; end if;
  execute changed;

  def := pg_get_functiondef('public.coop_growth_bonus(uuid)'::regprocedure);
  changed := replace(def, 'count(m.member_id) >= 2', 'count(m.member_id) = 6');
  if def=changed then raise exception 'Missing bonus threshold'; end if;
  execute changed;

  def := pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  changed := replace(def, 'public.coop_growth_bonus(target) then 1.2 else 1',
                          'public.coop_growth_bonus(target) then 1.3 else 1');
  if def=changed then raise exception 'Missing watering multiplier'; end if;
  execute changed;
end
$migration$;