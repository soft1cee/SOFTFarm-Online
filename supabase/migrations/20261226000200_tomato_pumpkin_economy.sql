insert into public.crop_level_settings (crop_id,level,seed_price,growth_minutes,yield_multiplier,sell_price)
values
('tomato',1,5000,10,1,5500),
('tomato',2,10400,11,2,5500),
('tomato',3,15800,12,3,5500),
('tomato',4,21200,13,4,5500),
('tomato',5,26500,14,5,5500),
('pumpkin',1,17000,30,1,20000),
('pumpkin',2,35500,40,2,20000),
('pumpkin',3,54000,50,3,20000),
('pumpkin',4,72500,60,4,20000),
('pumpkin',5,89000,70,5,20000)
on conflict (crop_id,level) do update set seed_price=excluded.seed_price,growth_minutes=excluded.growth_minutes,yield_multiplier=excluded.yield_multiplier,sell_price=excluded.sell_price,updated_at=now();
