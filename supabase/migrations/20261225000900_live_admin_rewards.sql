do $migration$
declare def text; updated text;
begin
 def:=pg_get_functiondef('public.admin_adjust_player_gold(text,integer)'::regprocedure);
 updated:=replace(def,$$+gold_delta)),true),$$,
 $$+gold_delta)),true)||jsonb_build_object('saveSource','admin-gold','adminRevision',coalesce((snapshot->>'adminRevision')::bigint,0)+1),$$);
 if updated=def then raise exception 'Gold update signature changed'; end if;
 execute updated;
 def:=pg_get_functiondef('public.admin_farm_item(uuid,text,integer)'::regprocedure);
 updated:=replace(def,$$jsonb_build_object('saveSource','admin')$$,
 $$jsonb_build_object('saveSource','admin','adminRevision',coalesce((state->>'adminRevision')::bigint,0)+1,'adminItem',item)$$);
 if updated=def then raise exception 'Item update signature changed'; end if;
 execute updated;
 def:=pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
 updated:=replace(def,$$select snapshot into old_state from public.farms where owner_id=me for update;$$,$$
 select snapshot into old_state from public.farms where owner_id=me for update;
 if coalesce((old_state->>'adminRevision')::bigint,0) <> coalesce((state->>'adminRevision')::bigint,0) then
   raise exception 'Admin update pending';
 end if;$$);
 if updated=def then raise exception 'Save signature changed'; end if;
 execute updated;
end $migration$;
