-- Same winter window, per-account round and ownership rules as Santa Hat.
-- Existing hat draw receipts remain authoritative for old and new clients.
create table farm_activity_private.santa_wing01_draws (
  player_id uuid primary key references auth.users(id) on delete cascade,
  winter_round bigint not null
);
alter table farm_activity_private.santa_wing01_draws enable row level security;
revoke all on farm_activity_private.santa_wing01_draws from public,anon,authenticated;

create function public.farm_santa_rewards_draw(requested_round bigint,p_revision bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid(); stamp bigint; active_round bigint;
  state jsonb; inventory jsonb;
  hat_status text:='owned'; wing_status text:='owned'; awards jsonb:='[]'::jsonb;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  stamp:=floor(extract(epoch from clock_timestamp()));
  active_round:=stamp/1800;
  if requested_round is distinct from active_round or stamp%1800>=300 then
    return jsonb_build_object('status','inactive');
  end if;
  select snapshot into state from public.farms where owner_id=me for update;
  if state is null then return jsonb_build_object('status','unavailable');end if;
  inventory:=case when jsonb_typeof(state->'harvestInventory')='object' then state->'harvestInventory'
    else jsonb_build_object('turnip',coalesce((state->>'turnips')::int,0)) end;

  -- Retain the original 25% hat roll and its existing account receipt.
  if coalesce((inventory->>'santa-hat')::int,0)<=0 then
    insert into public.santa_hat_draws(player_id,winter_round) values(me,active_round)
    on conflict(player_id) do update set winter_round=excluded.winter_round
      where santa_hat_draws.winter_round<excluded.winter_round;
    if not found then hat_status:='already_drawn';
    elsif random()<0.25 then
      inventory:=jsonb_set(inventory,'{santa-hat}','1'::jsonb);
      awards:=awards||jsonb_build_array('santa-hat');hat_status:='won';
    else hat_status:='missed';end if;
  end if;

  -- Independent 10% chance, once per winter round, until Wing01 is owned.
  -- Owning a hat does not remove eligibility for the wing (and vice versa).
  if coalesce((inventory->>'wing01')::int,0)<=0 then
    insert into farm_activity_private.santa_wing01_draws(player_id,winter_round) values(me,active_round)
    on conflict(player_id) do update set winter_round=excluded.winter_round
      where santa_wing01_draws.winter_round<excluded.winter_round;
    if not found then wing_status:='already_drawn';
    elsif random()<0.10 then
      inventory:=jsonb_set(inventory,'{wing01}','1'::jsonb);
      awards:=awards||jsonb_build_array('wing01');wing_status:='won';
    else wing_status:='missed';end if;
  end if;

  -- Only one authoritative farm update, even if both rewards are won.
  if jsonb_array_length(awards)>0 then
    state:=(state-'adminItem')||jsonb_build_object('harvestInventory',inventory,
      'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,'saveSource','santa-reward');
    update public.farms set snapshot=state,updated_at=now() where owner_id=me;
    return jsonb_build_object('status','complete','hat',hat_status,'wing01',wing_status,'awards',awards,'state',state);
  end if;
  -- If a winning response was lost, a retry in the same round can reconcile
  -- the current authoritative snapshot without rolling or rewarding again.
  if p_revision is not null and coalesce((state->>'adminRevision')::bigint,0)>p_revision then
    return jsonb_build_object('status','complete','hat',hat_status,'wing01',wing_status,'awards',awards,'state',state);
  end if;
  return jsonb_build_object('status','complete','hat',hat_status,'wing01',wing_status,'awards',awards);
end $$;
revoke all on function public.farm_santa_rewards_draw(bigint,bigint) from public,anon,authenticated;
grant execute on function public.farm_santa_rewards_draw(bigint,bigint) to authenticated;

-- Preserve the source marker as server-only, without modifying existing saves.
do $migration$
declare original text; changed text;
begin
  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,$old$if source in ('admin-pen','coop-harvest') then raise exception 'Invalid save source'; end if;$old$,
    $new$if source in ('admin-pen','coop-harvest','santa-reward') then raise exception 'Invalid save source'; end if;$new$);
  if changed=original then raise exception 'Missing server source guard';end if;
  execute changed;
end $migration$;
