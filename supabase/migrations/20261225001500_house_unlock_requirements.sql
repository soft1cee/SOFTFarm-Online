do $migration$
declare
  original text;
  changed text;
begin
  original := pg_get_functiondef('public.farm_purchase_crop_thief(text)'::regprocedure);
  changed := replace(original, $$<2 then raise exception 'House level 2 required'$$,
                               $$<3 then raise exception 'ต้องอัปเกรดบ้านเป็นขั้น 3 ก่อนซื้อที่ขโมยพืช'$$);
  if changed=original then raise exception 'Missing thief requirement'; end if;
  execute changed;

  original := pg_get_functiondef('public.farm_purchase_upgrade(text)'::regprocedure);
  changed := replace(original, $$if lvl<2 then raise exception 'House level 2 required'$$,
                               $$if lvl<3 then raise exception 'ต้องอัปเกรดบ้านเป็นขั้น 3 ก่อนซื้อที่ขโมยพืช'$$);
  if changed=original then raise exception 'Missing legacy thief requirement'; end if;
  execute changed;

  original := pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure);
  changed := replace(original, $$  foreach crop in array$$, $$  if (state->>'houseLevel')::int < 2 and exists (
    select 1 from unnest(array['chicken','pig','cow']) as pen(kind)
    where coalesce((state->'animalZonesUnlocked'->>kind)::boolean, (state->>'animalZoneUnlocked')::boolean, false)
      and not coalesce((old_state->'animalZonesUnlocked'->>kind)::boolean, (old_state->>'animalZoneUnlocked')::boolean, false)
  ) then raise exception 'ต้องอัปเกรดบ้านเป็นขั้น 2 ก่อนปลดล็อกโซนเลี้ยงสัตว์'; end if;
  foreach crop in array$$);
  if changed=original then raise exception 'Missing save validation anchor'; end if;
  execute changed;
end
$migration$;