create table public.santa_hat_draws (
  player_id uuid primary key references auth.users(id) on delete cascade,
  winter_round bigint not null
);
alter table public.santa_hat_draws enable row level security;
revoke all on public.santa_hat_draws from anon,authenticated;

create function public.farm_santa_hat_draw(requested_round bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  stamp bigint;
  active_round bigint;
  state jsonb;
  inventory jsonb;
begin
  if me is null then raise exception 'Sign in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  stamp:=floor(extract(epoch from clock_timestamp()));
  active_round:=stamp/1800;
  if requested_round is distinct from active_round or stamp%1800>=300 then
    return jsonb_build_object('status','inactive');
  end if;
  select snapshot into state from public.farms where owner_id=me for update;
  if state is null then return jsonb_build_object('status','unavailable'); end if;
  inventory:=coalesce(state->'harvestInventory','{}'::jsonb);
  if coalesce((inventory->>'santa-hat')::int,0)>0 then
    return jsonb_build_object('status','owned');
  end if;
  insert into public.santa_hat_draws(player_id,winter_round) values(me,active_round)
  on conflict(player_id) do update set winter_round=excluded.winter_round
    where santa_hat_draws.winter_round<excluded.winter_round;
  if not found then return jsonb_build_object('status','already_drawn'); end if;
  if random()>=0.25 then return jsonb_build_object('status','missed'); end if;

  state:=state||jsonb_build_object(
    'harvestInventory',jsonb_set(inventory,'{santa-hat}','1'::jsonb),
    'adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,
    'adminItem','item:santa-hat',
    'saveSource','admin'
  );
  update public.farms set snapshot=state,updated_at=now() where owner_id=me;
  return jsonb_build_object('status','won','state',state);
end $$;
revoke all on function public.farm_santa_hat_draw(bigint) from public,anon;
grant execute on function public.farm_santa_hat_draw(bigint) to authenticated;
