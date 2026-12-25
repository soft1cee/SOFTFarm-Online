alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland)|fish-(carp|snakehead|tilapia)|wooden-rod|fishing-bait)$');

insert into public.farm_upgrade_settings(key,price) values
  ('wooden-rod',1200),('fishing-bait',20)
on conflict (key) do nothing;

do $migration$
declare original text; updated text;
begin
  original:=pg_get_functiondef('public.farm_fishing(text,numeric,numeric)'::regprocedure);
  updated:=replace(original,
    $old$cost:=case when action='rod' then 1200 else 20 end;$old$,
    $new$if exists(select 1 from public.item_sale_settings where item_id='gear:'||item and not enabled) then
      raise exception 'สินค้านี้ปิดขาย';
    end if;
    select price into cost from public.farm_upgrade_settings where key=item;
    if cost is null then raise exception 'ยังไม่ได้ตั้งราคาสินค้า'; end if;$new$);
  if original=updated then raise exception 'Missing fishing purchase branch'; end if;
  execute updated;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='farm_upgrade_settings') then
    alter publication supabase_realtime add table public.farm_upgrade_settings;
  end if;
end $migration$;
