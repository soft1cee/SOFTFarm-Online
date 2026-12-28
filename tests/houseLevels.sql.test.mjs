import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const ordinary='11111111-1111-4111-8111-111111111111',staff='22222222-2222-4222-8222-222222222222',admin='33333333-3333-4333-8333-333333333333',legacy='44444444-4444-4444-8444-444444444444';
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema farm_activity_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.profiles(id uuid primary key,is_admin boolean default false,username text);
grant usage on schema auth to authenticated;grant select on public.profiles to authenticated;
create table public.farm_staff(player_id uuid primary key);
create table public.farms(owner_id uuid primary key references auth.users,snapshot jsonb not null,updated_at timestamptz default now());
create table public.coop_rooms(owner_id uuid primary key);
create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);
create table farm_activity_private.staff_walkers(staff_id uuid,expires_at timestamptz);
create table public.farm_upgrade_settings(key text primary key constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland|moonfox|mushroom|starlight|catroyal)|fish-(carp|snakehead|tilapia)|wooden-rod|fishing-bait|fashion-gacha)$'),price integer not null check(price>=0));
alter table public.farm_upgrade_settings enable row level security;
grant select,insert,update on public.farm_upgrade_settings to authenticated;
create policy upgrade_read on public.farm_upgrade_settings for select to authenticated using(true);
create policy upgrade_admin on public.farm_upgrade_settings for update to authenticated using(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin)) with check(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin));
create table public.item_sale_settings(item_id text primary key,enabled boolean not null default true);
alter table public.item_sale_settings enable row level security;
grant select,insert,update on public.item_sale_settings to authenticated;
create policy sales_read on public.item_sale_settings for select to authenticated using(true);
create policy sales_admin on public.item_sale_settings for all to authenticated using(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin)) with check(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin));
create table public.crop_level_settings(crop_id text,level int,yield_multiplier numeric,sell_price numeric,growth_minutes numeric);
create function public.farm_growth_clock(numeric) returns numeric language sql immutable as $$select $1$$;
-- Unrelated existing plot/fashion guards are covered by their own regression
-- suites; stub only the dependencies to exercise the exact live save function.
create function farm_activity_private.validate_plot_save(uuid,jsonb,jsonb) returns void language sql as $$select$$;
create function farm_activity_private.guard_fashion_inventory(jsonb,jsonb) returns jsonb language sql as $$select $1$$;
create function farm_activity_private.fashion_gacha_catalog() returns table(item text,rarity text,tier_weight int) language sql as $$select 'farm-fashion-fake','common',60$$;
create function farm_activity_private.fashion_save(jsonb,jsonb) returns jsonb language sql as $$select $1$$;
`);
const pen=await fs.readFile(new URL('../supabase/migrations/20261226165000_atomic_animal_pen_purchase.sql',import.meta.url),'utf8');
await db.exec(pen.slice(0,pen.indexOf('create function public.farm_purchase_animal_pen')));
const fixture=JSON.parse(await fs.readFile(process.env.HOUSE_LEVELS_LIVE_DDL??new URL('./fixtures/houseLevelsSchema.json',import.meta.url),'utf8'));
for(const {ddl} of fixture)await db.exec(ddl);
for(const sig of ['public.farm_purchase_upgrade(text)','public.save_game_farm(jsonb,text)','public.farm_asset_leaderboard()']){
 await db.exec('revoke all on function '+sig+' from public,anon;grant execute on function '+sig+' to authenticated');
}
const base={version:1,gold:100000,houseLevel:5,adminRevision:0,seedGiftRevision:0,resetToken:'r1',plotLayoutVersion:2,seedInventory:{'turnip-lv1':3},seeds:3,harvestInventory:{turnip:8,wing01:1},turnips:8,plots:[],animals:[],queue:[],player:{x:816,y:304},animalZonesUnlocked:{chicken:true,pig:false,cow:false},animalZoneUnlocked:true};
for(const [id,name] of [[ordinary,'ordinary'],[staff,'staff'],[admin,'admin'],[legacy,'legacy']]){
 await db.query('insert into auth.users values($1,null)',[id]);await db.query('insert into profiles values($1,$2,$3)',[id,id===admin,name]);await db.query('insert into farms(owner_id,snapshot) values($1,$2)',[id,JSON.stringify({...base,houseLevel:id===legacy?1:5})]);
}
await db.query('insert into farm_staff values($1)',[staff]);
await db.exec("insert into farm_upgrade_settings values('house-2',1000),('house-3',5000),('house-4',15000),('house-5',50000),('fashion-gacha',100000);insert into item_sale_settings values('gear:fashion-gacha',false),('house:house-2',false)");
const all=async()=>(await db.query('select * from farms order by owner_id')).rows;
const before=await all(),prices=(await db.query('select * from farm_upgrade_settings order by key')).rows,sales=(await db.query('select * from item_sale_settings order by item_id')).rows;
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261228020400_house_levels_ten.sql',import.meta.url),'utf8'));
assert.deepEqual(await all(),before);assert.deepEqual((await db.query('select * from farm_upgrade_settings order by key')).rows,prices);
assert.deepEqual((await db.query("select * from item_sale_settings where item_id in ('gear:fashion-gacha','house:house-2') order by item_id")).rows,sales);
assert.equal((await db.query("select count(*)::int n from item_sale_settings where item_id like 'house:house-%' and item_id<>'house:house-2' and enabled=false")).rows[0].n,5);
const ctx=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role)};
const buy=async(l,p=100,r=0,reset='r1')=>(await db.query('select public.farm_purchase_house($1,$2,$3,$4) s',[l,p,r,reset])).rows[0].s;
const save=async(s,src='auto')=>await db.query('select public.save_game_farm($1::jsonb,$2)',[JSON.stringify(s),src]);
const state=async(id)=>{await db.exec('reset role');return (await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot};
await ctx('','anon');await assert.rejects(buy(6),/permission denied/);
await ctx(ordinary);await assert.rejects(buy(6),/ยังไม่ได้กำหนดราคาบ้าน/);
await assert.rejects(db.query("insert into farm_upgrade_settings values('house-6',100)"),/row-level security/);
await ctx(staff);await assert.rejects(buy(6),/ยังไม่ได้กำหนดราคาบ้าน/);
await ctx(admin);await db.exec("insert into farm_upgrade_settings values('house-6',0)");
await assert.rejects(buy(6,0),/ยังไม่ได้กำหนดราคาบ้าน/);
await db.exec("update farm_upgrade_settings set price=100 where key='house-6'");
await ctx(ordinary);await assert.rejects(buy(6),/ยังไม่เปิดขาย/);
await ctx(staff);let s=await buy(6);assert.equal(s.houseLevel,6);assert.equal(s.gold,99900);assert.equal(s.adminRevision,1);
await assert.rejects(buy(6),/Admin update pending/);
await ctx(admin);await db.exec("update item_sale_settings set enabled=true where item_id='house:house-6'");
await ctx(ordinary);await assert.rejects(buy(7),/House level changed/);await assert.rejects(buy(6,99),/ราคาบ้านเปลี่ยนแปลง/);await assert.rejects(buy(6,100,0,'old'),/Farm reset/);
await db.exec('reset role');await db.query('insert into coop_members values($1,$2,now())',[staff,ordinary]);await ctx(ordinary);await assert.rejects(buy(6),/Return to own farm/);
await db.exec('reset role');await db.exec('delete from coop_members');await ctx(ordinary);s=await buy(6);assert.equal(s.houseLevel,6);assert.equal(s.gold,99900);assert.deepEqual(s.plots,base.plots);assert.equal(s.harvestInventory.wing01,1);
await assert.rejects(buy(6,100,1),/House level changed/);
await assert.rejects(save({...base}),/Admin update pending/);
await ctx(admin);await db.exec("insert into farm_upgrade_settings values('house-7',200),('house-8',300),('house-9',400),('house-10',500);update item_sale_settings set enabled=true where item_id in ('house:house-7','house:house-8','house:house-9','house:house-10')");
await ctx(ordinary);for(let i=7;i<=10;i++){s=await buy(i,(i-5)*100,i-6);assert.equal(s.houseLevel,i);}
assert.equal(s.gold,98500);assert.equal(s.adminRevision,5);
await assert.rejects(buy(10,500,5),/Maximum house level/);
await assert.rejects(db.query("select public.farm_purchase_upgrade('house')"),/Maximum house level/);
await save({...s,houseLevel:5,player:{x:817,y:305}});s=await state(ordinary);assert.equal(s.houseLevel,10,'old cached save never downgrades owned high tier');assert.equal(s.player.x,817);
await ctx(ordinary);await assert.rejects(save(s,'house-upgrade'),/Invalid save source/);
const leaderboard=(await db.query('select house_value::int as n from public.farm_asset_leaderboard() where username=\'ordinary\'')).rows[0];assert.equal(leaderboard.n,72500);
await ctx(legacy);await assert.rejects(db.query("select public.farm_purchase_upgrade('house')"),/ยังไม่เปิดขาย/);
await ctx(admin);await db.exec("update item_sale_settings set enabled=true where item_id='house:house-2'");
await ctx(legacy);let old=(await db.query("select public.farm_purchase_upgrade('house') s")).rows[0].s;assert.equal(old.houseLevel,2);assert.equal(old.gold,99000);
await save({...old,houseLevel:10});assert.equal((await state(legacy)).houseLevel,2,'forged level ignored');
await db.close();console.log('PASS: exact live house purchase/save/leaderboard DDL, no player migration writes, existing settings preserved, new 6–10 default closed/unpriced, staff preview, role/RLS, quote/revision/reset/target checks, one debit per tier, 10 persists through legacy saves, stale/forged refused, leaderboard assets');
