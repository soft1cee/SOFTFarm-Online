-- Server-owned monotonic map revision. No backfill and no extra network requests.
-- All writers (including legacy clients/save RPCs) get the same per-map ordering.
create function farm_activity_private.stamp_plot_revision() returns trigger
language plpgsql set search_path='' as $$
declare prior bigint:=0; changed boolean;
begin
  if TG_OP='UPDATE' then
    if jsonb_typeof(old.snapshot->'plotRevision')='number' and old.snapshot->>'plotRevision' ~ '^[0-9]{1,15}$'
      then prior:=(old.snapshot->>'plotRevision')::bigint; end if;
    changed:=old.snapshot->'plots' is distinct from new.snapshot->'plots'
      or old.snapshot->>'resetToken' is distinct from new.snapshot->>'resetToken';
  else changed:=coalesce(new.snapshot->'plots','[]'::jsonb)<>'[]'::jsonb; end if;
  new.snapshot:=new.snapshot||jsonb_build_object('plotRevision',prior+case when changed then 1 else 0 end);
  return new;
end $$;
revoke all on function farm_activity_private.stamp_plot_revision() from public,anon,authenticated;
create trigger farm_stamp_plot_revision before insert or update of snapshot on public.farms
for each row execute function farm_activity_private.stamp_plot_revision();

-- RETURNING reads the exact row that the existing transaction wrote, with its
-- revision assigned by the trigger. No additional SQL lookup/round trip.
do $migration$
declare original text; changed text; f regprocedure; old_return text; new_return text;
begin
  foreach f in array array[
    'public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure,
    'public.coop_harvest_batch(uuid,jsonb,text)'::regprocedure
  ] loop
    original:=pg_get_functiondef(f);
    changed:=replace(original,'update public.farms set snapshot=actor,updated_at=now() where owner_id=me;',
      'update public.farms set snapshot=actor,updated_at=now() where owner_id=me returning snapshot into actor;');
    changed:=replace(changed,'update public.farms set snapshot=farm,updated_at=now() where owner_id=target;',
      'update public.farms set snapshot=farm,updated_at=now() where owner_id=target returning snapshot into farm;');
    old_return:=$old$return jsonb_build_object('actor',actor,'plots',plots$old$;
    new_return:=$new$return jsonb_build_object('actor',actor,'plotRevision',coalesce((case when me=target then actor else farm end->>'plotRevision')::bigint,0),'plots',plots$new$;
    changed:=replace(changed,old_return,new_return);
    if changed=original or strpos(changed,'returning snapshot into actor;')=0 or strpos(changed,'returning snapshot into farm;')=0 or strpos(changed,new_return)=0 or strpos(changed,old_return)>0
      then raise exception 'Unexpected co-op function definition: %',f; end if;
    execute changed;
  end loop;
  original:=pg_get_functiondef('public.coop_water_batch(uuid,jsonb,text)'::regprocedure);
  changed:=replace(original,'update public.farms set snapshot=farm,updated_at=now() where owner_id=target;',
    'update public.farms set snapshot=farm,updated_at=now() where owner_id=target returning snapshot into farm;');
  old_return:=$old$return jsonb_build_object('plots',plots$old$;
  new_return:=$new$return jsonb_build_object('plotRevision',coalesce((farm->>'plotRevision')::bigint,0),'plots',plots$new$;
  changed:=replace(changed,old_return,new_return);
  if changed=original or strpos(changed,'returning snapshot into farm;')=0 or strpos(changed,new_return)=0 or strpos(changed,old_return)>0
    then raise exception 'Unexpected water batch function definition'; end if;
  execute changed;
end $migration$;
