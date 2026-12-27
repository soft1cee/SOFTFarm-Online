-- The staff walk is not a normal Co-op room. Extend its existing heartbeat
-- payload with only the visible appearance, never private inventory/entitlements.
create function farm_activity_private.walk_appearance(p_selected text,p_snapshot jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare outfit text; wing text; hat boolean:=false; inventory jsonb:=coalesce(p_snapshot->'harvestInventory','{}'::jsonb); count_value jsonb;
begin
  outfit:=case when p_selected in ('gardener-man','gardener-woman','owner-man','owner-woman','owner-monk','owner-volt','owner-woodland','owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal')
    then p_selected else 'gardener-man' end;
  wing:=p_snapshot->>'equippedWing';
  if wing is null or wing not in ('wing01','wing02','firefly-aura','sakura-wings','star-halo') then
    wing:=case when p_snapshot->'wingEquipped'='true'::jsonb then 'wing01' else null end;
  end if;
  count_value:=inventory->wing;
  if not coalesce(case when jsonb_typeof(count_value)='number' then (count_value#>>'{}')::numeric>0 else false end,false) then wing:=null;end if;
  count_value:=inventory->'santa-hat';
  hat:=coalesce(p_snapshot->'santaHatEquipped'='true'::jsonb,false)
    and coalesce(case when jsonb_typeof(count_value)='number' then (count_value#>>'{}')::numeric>0 else false end,false);
  return jsonb_build_object('outfit',outfit,'wing',wing,'hat',hat);
end $$;
revoke all on function farm_activity_private.walk_appearance(text,jsonb) from public,anon,authenticated;

-- Patch only the two existing SELECTs. All role, hidden, map, lease and online
-- checks remain unchanged; no new heartbeat requests or database writes.
do $migration$
declare original text; changed text; patched text;
begin
  original:=pg_get_functiondef('public.farm_publish_presence_with_staff(numeric,numeric,uuid)'::regprocedure);
  changed:=replace(original,
    $old$jsonb_build_object('id',w.staff_id,'name',p.username,'x',w.x,'y',w.y)$old$,
    $new$jsonb_build_object('id',w.staff_id,'name',p.username,'x',w.x,'y',w.y)||farm_activity_private.walk_appearance(c.selected,f.snapshot)$new$);
  if changed=original then raise exception 'Missing visible staff payload marker';end if;
  patched:=replace(changed,
    $old$join auth.users tu on tu.id=w.target_id$old$,
    $new$join auth.users tu on tu.id=w.target_id
    left join public.farm_characters c on c.owner_id=w.staff_id
    left join public.farms f on f.owner_id=w.staff_id$new$);
  if patched=changed then raise exception 'Missing visible staff join marker';end if;
  execute patched;
  original:=pg_get_functiondef('public.farm_staff_walk(uuid,uuid,numeric,numeric,boolean,text)'::regprocedure);
  changed:=replace(original,
    $old$jsonb_build_object('id',p.id,'name',p.username,'x',o.x,'y',o.y,'outfit',c.selected)$old$,
    $new$jsonb_build_object('id',p.id,'name',p.username,'x',o.x,'y',o.y)||farm_activity_private.walk_appearance(c.selected,f.snapshot)$new$);
  if changed=original then raise exception 'Missing staff walk peer payload marker';end if;
  patched:=replace(changed,
    $old$left join public.farm_characters c on c.owner_id=p.id$old$,
    $new$left join public.farm_characters c on c.owner_id=p.id
    left join public.farms f on f.owner_id=p.id$new$);
  if patched=changed then raise exception 'Missing staff walk peer join marker';end if;
  execute patched;
end $migration$;
