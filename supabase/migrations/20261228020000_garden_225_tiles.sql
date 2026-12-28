-- 225 logical plots: preserve every legacy logical ID and add only (17..19,10..12).
-- No table, trigger, data, grants, ownership, publication, quota or Realtime changes.
do $migration$
declare sig regprocedure; original text; changed text; old_guard text; new_guard text;
  old_acl aclitem[]; old_owner oid; old_security boolean; old_config text[];
begin
  foreach sig in array array[
    'public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure,
    'public.coop_request(uuid,text,integer,integer,text)'::regprocedure,
    'public.coop_water_batch(uuid,jsonb,text)'::regprocedure,
    'public.coop_harvest_batch(uuid,jsonb,text)'::regprocedure,
    'farm_activity_private.validate_plot_save(uuid,jsonb,jsonb)'::regprocedure
  ] loop
    if sig in ('public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure,
               'public.coop_request(uuid,text,integer,integer,text)'::regprocedure) then
      old_guard:=$old$or (tile_col between -8 and 2 and tile_col not in (-5,-1)
                 and tile_row between 9 and 21 and tile_row<>15))$old$;
      new_guard:=$new$or (tile_col between -8 and 2 and tile_col not in (-5,-1)
                 and tile_row between 9 and 21 and tile_row<>15)
             or (tile_col between 17 and 19 and tile_row between 10 and 12))$new$;
    elsif sig in ('public.coop_water_batch(uuid,jsonb,text)'::regprocedure,
                  'public.coop_harvest_batch(uuid,jsonb,text)'::regprocedure) then
      old_guard:=$old$or (col between -8 and 2 and col not in (-5,-1) and row_no between 9 and 21 and row_no<>15))$old$;
      new_guard:=$new$or (col between -8 and 2 and col not in (-5,-1) and row_no between 9 and 21 and row_no<>15)
      or (col between 17 and 19 and row_no between 10 and 12))$new$;
    else
      -- Old clients may filter the nine new IDs at restore, then send a snapshot
      -- that omits them. Solo harvest can legally remove an entire record, so
      -- only new clients with the explicit layout marker may alter those IDs.
      -- Reject instead of silently merging (which could conflict with rewards).
      old_guard:=$old$then raise exception 'Invalid plot save';end if;

  -- An owner cannot invent another player's plot ownership to bypass quota.$old$;
      new_guard:=$new$then raise exception 'Invalid plot save';end if;

  -- A legacy client may preserve a record exactly, but never omit/rewrite it.
  if p_new->>'plotLayoutVersion' is distinct from '2' and exists(
    (select o from jsonb_array_elements(old_plots) o
      where o->>'col' in ('17','18','19') and o->>'row' in ('10','11','12')
      except all
     select n from jsonb_array_elements(new_plots) n
      where n->>'col' in ('17','18','19') and n->>'row' in ('10','11','12'))
    union all
    (select n from jsonb_array_elements(new_plots) n
      where n->>'col' in ('17','18','19') and n->>'row' in ('10','11','12')
      except all
     select o from jsonb_array_elements(old_plots) o
      where o->>'col' in ('17','18','19') and o->>'row' in ('10','11','12'))
  ) then raise exception 'Farm layout updated. Refresh game.';end if;

  -- An owner cannot invent another player's plot ownership to bypass quota.$new$;
    end if;

    -- Normalize SQL file line endings, including Windows Git checkouts.
    old_guard:=replace(old_guard,E'\r\n',E'\n');
    new_guard:=replace(new_guard,E'\r\n',E'\n');
    original:=pg_get_functiondef(sig);
    -- Safe to rerun, but only when exactly one complete expected replacement exists.
    if position(new_guard in original)>0 then
      if length(original)-length(replace(original,new_guard,''))<>length(new_guard)
        then raise exception 'Ambiguous updated crop guard in %',sig;end if;
      continue;
    end if;
    if length(original)-length(replace(original,old_guard,''))<>length(old_guard)
      then raise exception 'Missing or ambiguous existing crop guard in %',sig;end if;
    select proacl,proowner,prosecdef,proconfig into old_acl,old_owner,old_security,old_config
      from pg_proc where oid=sig;
    changed:=replace(original,old_guard,new_guard);
    execute changed;
    if exists(select 1 from pg_proc where oid=sig and
      (proacl is distinct from old_acl or proowner is distinct from old_owner
       or prosecdef is distinct from old_security or proconfig is distinct from old_config))
      then raise exception 'Function authorization unexpectedly changed: %',sig;end if;
  end loop;
end $migration$;
