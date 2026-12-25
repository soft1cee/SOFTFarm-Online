alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check
  check (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring))$');

insert into public.farm_upgrade_settings(key,price) values
  ('character-owner-trail',25000),('character-owner-forge',25000),
  ('character-owner-orchard',25000),('character-owner-amber',25000),
  ('character-owner-ring',25000)
on conflict do nothing;

do $migration$
declare def text; expanded text; updated text;
begin
  def:=pg_get_functiondef('public.farm_choose_character(text)'::regprocedure);
  expanded:=replace(def,$old$'owner-man','owner-woman')$old$,
    $new$'owner-man','owner-woman','owner-trail','owner-forge','owner-orchard','owner-amber','owner-ring')$new$);
  if def=expanded then raise exception 'Missing character whitelist'; end if;
  updated:=replace(expanded,$old$   select price into cost from public.farm_upgrade_settings$old$,
    $new$   if exists(select 1 from public.item_sale_settings where item_id='character:'||outfit and enabled=false) then
     raise exception 'Character is not for sale';
   end if;
   select price into cost from public.farm_upgrade_settings$new$);
  if expanded=updated then raise exception 'Missing character purchase branch'; end if;
  execute updated;
end $migration$;
