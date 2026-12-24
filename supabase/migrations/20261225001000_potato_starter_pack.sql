alter table public.farms alter column snapshot set default
  '{"version":1,"gold":250,"level":1,"exp":0,"seeds":0,"turnips":0,"plots":[],"seedInventory":{"potato-lv1":6},"selectedSeedId":"potato-lv1","hoeId":"stone","hoeInventory":["stone"],"hoeUses":25,"hoeCharges":{"stone":25}}'::jsonb;
