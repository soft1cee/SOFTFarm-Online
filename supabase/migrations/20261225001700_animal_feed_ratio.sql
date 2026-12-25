alter table public.animal_settings
  add column feed_crop_cost integer not null default 5
  check (feed_crop_cost > 0);
