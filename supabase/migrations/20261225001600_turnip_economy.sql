insert into public.crop_level_settings
  (crop_id,level,seed_price,growth_minutes,yield_multiplier,sell_price)
values
  ('turnip',1,450,4,1,500),
  ('turnip',2,945,4.2,2,500),
  ('turnip',3,1440,4.4,3,500),
  ('turnip',4,1935,4.6,4,500),
  ('turnip',5,2425,4.8,5,500)
on conflict (crop_id,level) do update
set seed_price=excluded.seed_price,
    growth_minutes=excluded.growth_minutes,
    yield_multiplier=excluded.yield_multiplier,
    sell_price=excluded.sell_price,
    updated_at=now();