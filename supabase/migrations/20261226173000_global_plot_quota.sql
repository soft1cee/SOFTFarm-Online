-- v1.0.9: both active tilled cells and planted crops have one per-player
-- quota across every farm, based on the player's OWN house level.
-- Existing over-limit farms are grandfathered: no crops are deleted.
create function farm_activity_private.plot_limit(state jsonb) returns integer
language sql immutable set search_path='' as $$
  select case state->>'houseLevel' when '2' then 24 when '3' then 30 when '4' then 36 when '5' then 36 else 18 end
$$;

create function farm_activity_private.map_plot_usage(p_player uuid,p_owner uuid,p_plots jsonb)
returns table(tilled integer,planted integer)
language sql immutable set search_path='' as $$
  select count(*) filter (where value->>'tilled'='true' and coalesce(value->>'tilledBy',p_owner::text)=p_player::text)::int,
    count(*) filter (where value->>'plantedAt' is not null and coalesce(value->>'plantedBy',p_owner::text)=p_player::text)::int
  from jsonb_array_elements(case when jsonb_typeof(p_plots)='array' then p_plots else '[]'::jsonb end)
$$;

-- This runs only on plot changes or explicit quota refresh, not on every
-- movement autosave. The same actor advisory lock serializes allocations.
create function farm_activity_private.plot_usage(p_player uuid,p_exclude uuid default null)
returns table(tilled integer,planted integer)
language sql stable security definer set search_path='' as $$
  select coalesce(sum(u.tilled),0)::int,coalesce(sum(u.planted),0)::int
  from public.farms f
  cross join lateral farm_activity_private.map_plot_usage(p_player,f.owner_id,f.snapshot->'plots') u
  where (p_exclude is null or f.owner_id<>p_exclude)
    and (f.owner_id=p_player
      or f.snapshot->'plots' @> jsonb_build_array(jsonb_build_object('tilledBy',p_player::text))
      or f.snapshot->'plots' @> jsonb_build_array(jsonb_build_object('plantedBy',p_player::text)))
$$;

create function farm_activity_private.quota_for(p_player uuid,p_map uuid,p_state jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('limit',farm_activity_private.plot_limit(p_state),
    'otherTilled',u.tilled,'otherPlanted',u.planted)
  from farm_activity_private.plot_usage(p_player,coalesce(p_map,p_player)) u
$$;

-- A client can ask only for its own aggregate usage. The requested map is
-- simply excluded from that aggregate; no other user's information is returned.
create function public.farm_plot_quota(p_map uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); state jsonb;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Sign in required' using errcode='42501';end if;
  select snapshot into state from public.farms where owner_id=me;
  if state is null then raise exception 'Farm missing';end if;
  return farm_activity_private.quota_for(me,coalesce(p_map,me),state);
end $$;

-- Local/solo actions continue to feel immediate, while the existing save RPC
-- authoritatively rejects any allocation that exceeds global capacity.
create function farm_activity_private.validate_plot_save(p_player uuid,p_old jsonb,p_new jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare old_plots jsonb:=coalesce(p_old->'plots','[]'::jsonb);
  new_plots jsonb:=coalesce(p_new->'plots','[]'::jsonb);
  lim int:=farm_activity_private.plot_limit(p_new);
  old_count record; new_count record; other_count record;
  adding_tilled boolean; adding_planted boolean;
begin
  if old_plots is not distinct from new_plots then return;end if;
  if jsonb_typeof(new_plots) is distinct from 'array' or jsonb_typeof(old_plots) is distinct from 'array'
    then raise exception 'Invalid plot save';end if;

  -- An owner cannot invent another player's plot ownership to bypass quota.
  -- Existing foreign tilled/planted records can be saved as-is.
  if exists(select 1 from jsonb_array_elements(new_plots) n
    where n->>'tilled'='true' and coalesce(n->>'tilledBy',p_player::text)<>p_player::text
      and not exists(select 1 from jsonb_array_elements(old_plots) o where
        o->>'col'=n->>'col' and o->>'row'=n->>'row' and o->>'tilled'='true' and o->>'tilledBy'=n->>'tilledBy'))
    or exists(select 1 from jsonb_array_elements(new_plots) n
      where n->>'plantedAt' is not null and coalesce(n->>'plantedBy',p_player::text)<>p_player::text
        and not exists(select 1 from jsonb_array_elements(old_plots) o where
          o->>'col'=n->>'col' and o->>'row'=n->>'row' and o->>'plantedAt'=n->>'plantedAt' and o->>'plantedBy'=n->>'plantedBy'))
    or exists(select 1 from jsonb_array_elements(old_plots) o
      where o->>'plantedAt' is not null and coalesce(o->>'plantedBy',p_player::text)<>p_player::text
        and not exists(select 1 from jsonb_array_elements(new_plots) n where
          n->>'col'=o->>'col' and n->>'row'=o->>'row' and n->>'plantedAt'=o->>'plantedAt' and n->>'plantedBy'=o->>'plantedBy'))
    then raise exception 'Plot ownership changed. Refresh game.';end if;

  select * into old_count from farm_activity_private.map_plot_usage(p_player,p_player,old_plots);
  select * into new_count from farm_activity_private.map_plot_usage(p_player,p_player,new_plots);
  -- Identity-aware: pre-existing excess may remain/harvest/water, but cannot
  -- be replaced with new allocations that still exceed the new cap.
  adding_tilled:=new_count.tilled>old_count.tilled or exists(
    select 1 from jsonb_array_elements(new_plots) n
    where n->>'tilled'='true' and coalesce(n->>'tilledBy',p_player::text)=p_player::text
      and not exists(select 1 from jsonb_array_elements(old_plots) o where
        o->>'col'=n->>'col' and o->>'row'=n->>'row' and o->>'tilled'='true'
          and coalesce(o->>'tilledBy',p_player::text)=p_player::text));
  adding_planted:=new_count.planted>old_count.planted or exists(
    select 1 from jsonb_array_elements(new_plots) n
    where n->>'plantedAt' is not null and coalesce(n->>'plantedBy',p_player::text)=p_player::text
      and not exists(select 1 from jsonb_array_elements(old_plots) o where
        o->>'col'=n->>'col' and o->>'row'=n->>'row' and o->>'plantedAt'=n->>'plantedAt'
          and coalesce(o->>'plantedBy',p_player::text)=p_player::text));
  if not adding_tilled and not adding_planted then return;end if;
  select * into other_count from farm_activity_private.plot_usage(p_player,p_player);
  if adding_tilled and new_count.tilled+other_count.tilled>lim
    then raise exception 'Plot quota exceeded: พรวนดินได้สูงสุด % ช่องรวมทุกฟาร์ม',lim;end if;
  if adding_planted and new_count.planted+other_count.planted>lim
    then raise exception 'Plot quota exceeded: ปลูกได้สูงสุด % ต้นรวมทุกฟาร์ม',lim;end if;
end $$;

revoke all on function farm_activity_private.plot_limit(jsonb),
  farm_activity_private.map_plot_usage(uuid,uuid,jsonb),farm_activity_private.plot_usage(uuid,uuid),
  farm_activity_private.quota_for(uuid,uuid,jsonb),farm_activity_private.validate_plot_save(uuid,jsonb,jsonb)
  from public,anon,authenticated;
revoke all on function public.farm_plot_quota(uuid) from public,anon,authenticated;
grant execute on function public.farm_plot_quota(uuid) to authenticated;

-- Keep the live, already-tested action and save RPCs, changing only quota
-- checks and response metadata; no mutation of existing player snapshots.
do $migration$
declare original text; changed text;
begin
  original:=pg_get_functiondef('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure);
  changed:=regexp_replace(original,
    $old$if \(select count\(\*\) from jsonb_array_elements\(plots\) as p\(tile\)[[:space:]]+where tile->>'tilled'='true' and coalesce\(tile->>'tilledBy',target::text\)=me::text\)>=18 then[[:space:]]+raise exception 'พรวนดินได้สูงสุด 18 ช่อง กรุณาเก็บเกี่ยวเพื่อคืนพื้นที่';[[:space:]]+end if;$old$,
    $new$if (select tilled from farm_activity_private.plot_usage(me,null))>=farm_activity_private.plot_limit(actor) then
      raise exception 'พรวนดินได้สูงสุด % ช่องรวมทุกฟาร์ม',farm_activity_private.plot_limit(actor);
    end if;$new$);
  if changed=original then raise exception 'Missing live till limit guard';end if;
  original:=changed;
  changed:=replace(original,
    $old$if (select count(*) from jsonb_array_elements(plots) p where p->>'plantedAt' is not null and coalesce(p->>'plantedBy',target::text)=me::text)>=18 then raise exception 'ปลูกได้สูงสุด 18 ต้นต่อคนในฟาร์มนี้'; end if;$old$,
    $new$if (select planted from farm_activity_private.plot_usage(me,null))>=farm_activity_private.plot_limit(actor) then
      raise exception 'ปลูกได้สูงสุด % ต้นรวมทุกฟาร์ม',farm_activity_private.plot_limit(actor);
    end if;$new$);
  if changed=original then raise exception 'Missing live plant limit guard';end if;
  original:=changed;
  changed:=replace(original,
    $old$return jsonb_build_object('actor',actor,'plots',plots);$old$,
    $new$return jsonb_build_object('actor',actor,'plots',plots,'quota',
      case when action in ('hoe','seed') then farm_activity_private.quota_for(me,target,actor) else null end);$new$);
  if changed=original then raise exception 'Missing live action result';end if;
  execute changed;

  original:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed:=replace(original,
    $old$state:=state||jsonb_build_object('houseLevel',coalesce((old_state->>'houseLevel')::int,1));$old$,
    $new$state:=state||jsonb_build_object('houseLevel',coalesce((old_state->>'houseLevel')::int,1));
  perform farm_activity_private.validate_plot_save(me,old_state,state);$new$);
  if changed=original then raise exception 'Missing live save house guard';end if;
  execute changed;
end $migration$;
