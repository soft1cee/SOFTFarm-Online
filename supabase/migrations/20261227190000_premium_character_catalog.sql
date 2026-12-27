-- Introduce new premium characters without assigning a price or changing a wardrobe.
-- Prices are explicitly configured by an authenticated admin. New offers start
-- closed; old premium owners retain their existing selection and unlocks.
alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland|moonfox|mushroom|starlight|catroyal)|fish-(carp|snakehead|tilapia)|wooden-rod|fishing-bait)$');
-- Existing RLS already restricts UPDATE to admins. INSERT is needed only for
-- the four new keys, after an admin deliberately saves a price.
grant insert on public.farm_upgrade_settings to authenticated;
create policy upgrade_new_character_admin_insert on public.farm_upgrade_settings
  for insert to authenticated with check (
    key in ('character-owner-moonfox','character-owner-mushroom','character-owner-starlight','character-owner-catroyal')
    and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_admin)
  );
insert into public.item_sale_settings(item_id,enabled) values
  ('character:owner-moonfox',false),('character:owner-mushroom',false),
  ('character:owner-starlight',false),('character:owner-catroyal',false)
on conflict (item_id) do nothing;
insert into public.item_sale_settings(item_id,enabled) values
  ('character:owner-monk',false),('character:owner-volt',false),('character:owner-woodland',false)
on conflict (item_id) do update set enabled=false;

do $migration$
declare old_def text; updated text; guarded text;
begin
  old_def:=pg_get_functiondef('public.farm_choose_character(text)'::regprocedure);
  updated:=replace(old_def,$old$'owner-monk','owner-volt','owner-woodland')$old$,
    $new$'owner-monk','owner-volt','owner-woodland','owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal')$new$);
  if old_def=updated then raise exception 'Missing existing character whitelist'; end if;
  guarded:=replace(updated,$old$   if exists(select 1 from public.item_sale_settings where item_id='character:'||outfit and enabled=false) then$old$,
    $new$   if outfit in ('owner-monk','owner-volt','owner-woodland') then
     raise exception 'Character is retired';
   end if;
   if outfit in ('owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal')
     and not exists(select 1 from public.item_sale_settings where item_id='character:'||outfit and enabled=true) then
     raise exception 'Character is not for sale';
   end if;
   if exists(select 1 from public.item_sale_settings where item_id='character:'||outfit and enabled=false) then$new$);
  if guarded=updated then raise exception 'Missing existing character sale guard'; end if;
  execute guarded;
end $migration$;
