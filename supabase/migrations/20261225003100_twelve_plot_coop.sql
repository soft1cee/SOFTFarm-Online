do $migration$
declare def text; changed text; sig regprocedure;
begin
  foreach sig in array array[
    'public.coop_act(uuid,text,integer,integer,text,text)'::regprocedure,
    'public.coop_request(uuid,text,integer,integer,text)'::regprocedure
  ] loop
    def:=pg_get_functiondef(sig);
    changed:=replace(def,
      $old$tile_col not between 4 and 16 or tile_row not between 10 and 20 or tile_col=10 or tile_row in (13,17)$old$,
      $new$tile_col is null or tile_row is null
        or not ((tile_col between 4 and 16 and tile_col<>10
                 and tile_row between 10 and 20 and tile_row not in (13,17))
             or (tile_col between -8 and 2 and tile_col not in (-5,-1)
                 and tile_row between 9 and 21 and tile_row<>15))$new$);
    if def=changed then raise exception 'Missing crop-zone guard in %',sig; end if;
    execute changed;
  end loop;

  def:=pg_get_functiondef('public.coop_join(uuid)'::regprocedure);
  changed:=replace(def,'then 6 else 5 end','then 12 else 11 end');
  if def=changed then raise exception 'Missing co-op capacity guard'; end if;
  execute changed;
end $migration$;
