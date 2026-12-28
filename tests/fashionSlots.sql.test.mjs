import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',staff='33333333-3333-4333-8333-333333333333',admin='44444444-4444-4444-8444-444444444444';
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema farm_activity_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.profiles(id uuid primary key,is_admin boolean default false);
create table public.farm_staff(player_id uuid primary key);
create table public.farm_upgrade_settings(key text primary key constraint farm_upgrade_settings_key_check check
  (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man|trail|forge|orchard|amber|ring|monk|volt|woodland|moonfox|mushroom|starlight|catroyal)|fish-(carp|snakehead|tilapia)|wooden-rod|fishing-bait)$'),price integer not null check(price>=0));
alter table public.farm_upgrade_settings enable row level security;
grant select,insert,update on public.farm_upgrade_settings to authenticated;
grant select on public.profiles to authenticated;
create policy upgrade_read on public.farm_upgrade_settings for select to authenticated using(true);
create policy upgrade_admin on public.farm_upgrade_settings for update to authenticated using(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin)) with check(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin));
create table public.item_sale_settings(item_id text primary key,enabled boolean not null default true);
alter table public.item_sale_settings enable row level security;
grant select,insert,update on public.item_sale_settings to authenticated;
create policy sales_read on public.item_sale_settings for select to authenticated using(true);
create policy sales_admin on public.item_sale_settings for all to authenticated using(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin)) with check(exists(select 1 from public.profiles where id=(select auth.uid()) and is_admin));
grant usage on schema auth to authenticated;

create table public.farms(owner_id uuid primary key references auth.users,snapshot jsonb not null,updated_at timestamptz default now());
create table public.coop_rooms(owner_id uuid primary key);
create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);
create table farm_activity_private.staff_walkers(staff_id uuid,expires_at timestamptz);
create table farm_activity_private.fashion_gacha_receipts(owner_id uuid,request_id uuid,reset_token text,item text,rarity text,cost bigint,drawn_at timestamptz default now(),primary key(owner_id,request_id));
alter table farm_activity_private.fashion_gacha_receipts enable row level security;
revoke all on farm_activity_private.fashion_gacha_receipts from public,anon,authenticated;
create table farm_activity_private.staff_self_grant_receipts(owner_id uuid,request_id uuid,item text,quantity integer,granted_at timestamptz default now(),primary key(owner_id,request_id));
create function public.farm_is_staff() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.farm_staff where player_id=auth.uid())$$;
create function farm_activity_private.can_walk() returns boolean language sql stable security definer set search_path='' as $$select public.farm_is_staff()$$;
create function public.require_farm_admin() returns void language plpgsql security definer set search_path='' as $$begin if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_admin) then raise exception 'Admin only'; end if;end$$;
create function farm_activity_private.validate_plot_save(uuid,jsonb,jsonb) returns void language sql as $$select$$;
`);
const pen=await fs.readFile(new URL('../supabase/migrations/20261226165000_atomic_animal_pen_purchase.sql',import.meta.url),'utf8');
await db.exec(pen.slice(0,pen.indexOf('create function public.farm_purchase_animal_pen')));
// Capture via authorized schema-only pg_get_functiondef query. Never player rows.
// Use exact current production definitions when provided; checked-in fixture retains
// the source bodies from the read-only schema audit, allowing repeatable local tests.
const ddl=JSON.parse(await fs.readFile(process.env.FASHION_SLOTS_LIVE_DDL??new URL('./fixtures/fashionSlotsSchema.json',import.meta.url),'utf8'));
for(const {ddl:body} of ddl)await db.exec(body);
await db.exec('revoke all on function farm_activity_private.fashion_gacha_catalog(),farm_activity_private.guard_fashion_inventory(jsonb,jsonb),farm_activity_private.walk_appearance(text,jsonb) from public,anon,authenticated');
for(const signature of ['public.farm_draw_fashion(uuid,bigint,bigint,text)','public.save_game_farm(jsonb,text)','public.admin_farm_item(uuid,text,integer)','public.farm_staff_grant_self(text,integer,uuid,bigint,text)']){
  await db.exec('revoke all on function '+signature+' from public,anon;grant execute on function '+signature+' to authenticated');
}

const base={version:1,gold:6000,houseLevel:3,adminRevision:0,seedGiftRevision:0,resetToken:'r1',seedInventory:{'turnip-lv1':3},seeds:3,harvestInventory:{turnip:8,wing01:1,wing02:1,'santa-hat':1,'firefly-aura':1,'star-halo':1},turnips:8,plots:[],animals:[],queue:[],player:{x:744,y:282},animalZonesUnlocked:{chicken:true,pig:false,cow:false},animalZoneUnlocked:true,equippedWing:'star-halo',santaHatEquipped:true};
for(const id of [a,b,staff,admin]){
  await db.query('insert into auth.users values($1,null)',[id]);
  await db.query('insert into profiles values($1,$2)',[id,id===admin]);
  await db.query('insert into farms(owner_id,snapshot) values($1,$2)',[id,JSON.stringify(base)]);
}
await db.query('insert into farm_staff values($1)',[staff]);
await db.exec("insert into farm_upgrade_settings values('house-2',1000)");
// Synthetic existing administrator-configured price and open status at deployment.
await db.exec("alter table farm_upgrade_settings drop constraint farm_upgrade_settings_key_check; insert into farm_upgrade_settings values('fashion-gacha',100); insert into item_sale_settings values('gear:fashion-gacha',true)");
const all=async()=>(await db.query('select * from farms order by owner_id')).rows;
const before=await all(),prices=(await db.query('select * from farm_upgrade_settings order by key')).rows,sales=(await db.query('select * from item_sale_settings')).rows;
const rights=async()=>(await db.query("select proname,proacl::text,prosecdef,proconfig::text from pg_proc where proname in ('save_game_farm','admin_farm_item','farm_staff_grant_self','farm_draw_fashion','fashion_gacha_catalog','walk_appearance') order by proname")).rows;
const acl=await rights();
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261228020200_fashion_slots.sql',import.meta.url),'utf8'));
assert.deepEqual(await all(),before,'migration never modifies player rows');
assert.deepEqual((await db.query('select * from farm_upgrade_settings order by key')).rows,prices);
assert.deepEqual((await db.query('select * from item_sale_settings')).rows,sales);
assert.deepEqual(await rights(),acl,'existing grants, definer security and search paths unchanged');
const rows=(await db.query('select *,farm_activity_private.fashion_slot(item) slot from farm_activity_private.fashion_gacha_catalog()')).rows;
assert.equal(rows.length,50);assert.equal(new Set(rows.map(r=>r.item)).size,50);
for(const [tier,n,weight] of [['common',25,60],['rare',12,28],['epic',8,10],['legendary',5,2]]){assert.equal(rows.filter(r=>r.rarity===tier).length,n);assert(rows.filter(r=>r.rarity===tier).every(r=>r.tier_weight===weight));}
for(const [slot,count] of [['head',18],['back',16],['other',16]])assert.equal(rows.filter(r=>r.slot===slot).length,count);
const request=n=>'aaaaaaaa-aaaa-4aaa-8aaa-'+String(n).padStart(12,'0');
const ctx=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role)};
const save=async(s,source='auto')=>await db.query('select public.save_game_farm($1::jsonb,$2)',[JSON.stringify(s),source]);
const state=async(id)=>{await db.exec('reset role');return (await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot};
const slots=(head=null,back=null,other=null)=>({head,back,other});
const wire=async(s)=>(await db.query("select farm_activity_private.walk_appearance('gardener-man',$1) r",[JSON.stringify(s)])).rows[0].r;
let s=await state(a);
assert.deepEqual((await wire(s)).fashion,slots('santa-hat'), 'legacy both hat/head resolves Santa without discarding either inventory item');
await ctx(a);await save({...s,fashionCatalogVersion:1,equippedWing:'wing01',wingEquipped:true});
s=await state(a);assert.equal(s.equippedFashion,undefined);assert.equal(s.equippedWing,'wing01');assert.equal(s.santaHatEquipped,true);
assert.deepEqual((await wire(s)).fashion,slots('santa-hat','wing01'));
await ctx(a);await save({...s,fashionCatalogVersion:2,equippedFashion:slots('santa-hat','wing02','firefly-aura')});
s=await state(a);assert.deepEqual(s.equippedFashion,slots('santa-hat','wing02','firefly-aura'));assert.equal(s.equippedWing,'wing02');assert.equal(s.wingEquipped,false);assert.equal(s.santaHatEquipped,true);
assert.equal(s.fashionCatalogVersion,undefined);
assert.deepEqual(await wire(s),{outfit:'gardener-man',fashion:slots('santa-hat','wing02','firefly-aura'),wing:'wing02',hat:true});
await ctx(a);
// Old cached client can still save other progress but cannot clear/replace slots.
await save({...s,player:{x:750,y:285},gold:6001,equippedFashion:undefined,equippedWing:null,santaHatEquipped:false,fashionCatalogVersion:1});
s=await state(a);assert.deepEqual(s.equippedFashion,slots('santa-hat','wing02','firefly-aura'));assert.equal(s.gold,6001);assert.equal(s.player.x,750);
await ctx(a);await save({...s,equippedFashion:slots('star-halo','wing01',null),equippedWing:'wing01',santaHatEquipped:false});
s=await state(a);assert.deepEqual(s.equippedFashion,slots('santa-hat','wing02','firefly-aura'),'markerless forged modern-looking object ignored');
await ctx(a);await assert.rejects(save({...s,fashionCatalogVersion:2,equippedFashion:{head:null}}),/Invalid fashion equipment/);
await save({...s,fashionCatalogVersion:2,equippedFashion:slots('star-halo',null,'firefly-aura')});
s=await state(a);assert.deepEqual(s.equippedFashion,slots('star-halo',null,'firefly-aura'));assert.equal(s.equippedWing,'star-halo');assert.equal(s.santaHatEquipped,false);
await ctx(a);
const fake='farm-fashion-floating-bee';
await save({...s,fashionCatalogVersion:2,harvestInventory:{...s.harvestInventory,[fake]:999},equippedFashion:slots('wing01','star-halo',fake)});
s=await state(a);assert.deepEqual(s.equippedFashion,slots());assert.equal(s.equippedWing,null);assert.equal(s.harvestInventory[fake],undefined);
assert.equal(s.harvestInventory.wing01,1);assert.equal(s.harvestInventory['santa-hat'],1);
await ctx(admin);await db.query('select public.admin_farm_item($1,$2,1)',[a,'item:farm-fashion-phoenix-wings']);
await db.query('select public.admin_farm_item($1,$2,1)',[a,'item:farm-fashion-aurora-crown']);
await ctx(staff);const granted=(await db.query('select public.farm_staff_grant_self($1,1,$2,0,$3) r',['item:farm-fashion-floating-bee',request(60),'r1'])).rows[0].r;
assert.equal(granted.state.harvestInventory['farm-fashion-floating-bee'],1);
s=await state(a);await ctx(a);await save({...s,fashionCatalogVersion:2,equippedFashion:slots('farm-fashion-aurora-crown','farm-fashion-phoenix-wings','firefly-aura')});
const saved=await state(a);assert.equal(saved.equippedWing,'farm-fashion-phoenix-wings');
await ctx(admin);await db.query('select public.admin_farm_item($1,$2,0)',[a,'item:farm-fashion-phoenix-wings']);
s=await state(a);assert.deepEqual(s.equippedFashion,slots('farm-fashion-aurora-crown',null,'firefly-aura'));
assert.equal(s.equippedWing,'farm-fashion-aurora-crown');assert.equal(s.harvestInventory['farm-fashion-phoenix-wings'],0);
await ctx(a);await assert.rejects(save({...saved,fashionCatalogVersion:2}),/Admin update pending/);
assert.deepEqual((await state(a)).equippedFashion,slots('farm-fashion-aurora-crown',null,'firefly-aura'));
await ctx(a);await save({...s,fashionCatalogVersion:2,equippedFashion:slots()});s=await state(a);assert.deepEqual(s.equippedFashion,slots());assert.equal(s.equippedWing,null);
// Closed sale: real in-game Admin (farm_staff) and dashboard admin can test
// at the configured price. Ordinary players are still blocked, nobody can
// draw without a positive price, and the sale remains closed.
await db.exec('reset role');await db.exec("update item_sale_settings set enabled=false where item_id='gear:fashion-gacha'");
await ctx(b);await assert.rejects(db.query('select public.farm_draw_fashion($1,0,100,$2)',[request(70),'r1']),/ยังไม่เปิดใช้งาน/);
await db.exec('reset role');await db.exec("update farm_upgrade_settings set price=0 where key='fashion-gacha'");
await ctx(staff);await assert.rejects(db.query('select public.farm_draw_fashion($1,1,100,$2)',[request(71),'r1']),/ยังไม่เปิดใช้งาน/);
await db.exec('reset role');await db.exec("update farm_upgrade_settings set price=100 where key='fashion-gacha'");
await ctx(staff);const staffDraw=(await db.query('select public.farm_draw_fashion($1,1,100,$2) r',[request(71),'r1'])).rows[0].r;
assert.equal(staffDraw.cost,100);assert.equal(staffDraw.state.gold,5900);
await ctx(admin);const adminDraw=(await db.query('select public.farm_draw_fashion($1,0,100,$2) r',[request(72),'r1'])).rows[0].r;
assert.equal(adminDraw.cost,100);assert.equal(adminDraw.state.gold,5900);
await db.exec('reset role');assert.equal((await db.query("select enabled from item_sale_settings where item_id='gear:fashion-gacha'")).rows[0].enabled,false);
assert.deepEqual((await db.query('select player_id from farm_staff')).rows,[{player_id:staff}]);
await db.exec("update item_sale_settings set enabled=true where item_id='gear:fashion-gacha'");
await ctx(b);
const collected=new Set();const tierMap=new Map(rows.map(r=>[r.item,r.rarity]));
for(let i=1;i<=50;i++){
 const d=(await db.query('select public.farm_draw_fashion($1,$2,100,$3) r',[request(i),i-1,'r1'])).rows[0].r;
 assert.equal(d.cost,100);assert.equal(d.rarity,tierMap.get(d.item));assert.equal(d.state.harvestInventory[d.item],1);
 assert(!collected.has(d.item),'no duplicates');collected.add(d.item);assert.equal(d.state.gold,6000-i*100);
}
assert.equal(collected.size,50);
await assert.rejects(db.query('select public.farm_draw_fashion($1,50,100,$2)',[request(51),'r1']),/สะสมแฟชั่นครบแล้ว/);
const replay=(await db.query('select public.farm_draw_fashion($1,0,100,$2) r',[request(1),'r1'])).rows[0].r;
assert(replay.replayed);assert.equal(replay.state.gold,1000);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int as n from farm_activity_private.fashion_gacha_receipts where owner_id=$1',[b])).rows[0].n,50);
await ctx('','anon');await assert.rejects(db.query('select public.farm_draw_fashion($1,50,100,$2)',[request(51),'r1']),/permission denied/);
await db.exec('reset role');for(const role of ['anon','authenticated']){
  for(const sig of ['fashion_slot(text)','fashion_owned(jsonb,text)','fashion_slots(jsonb)','fashion_projection(jsonb)','fashion_reconcile(jsonb)','fashion_save(jsonb,jsonb)']){
    assert.equal((await db.query("select has_function_privilege($1,$2,'execute') p",[role,'farm_activity_private.'+sig])).rows[0].p,false);
  }
}
await db.close();console.log('PASS: live schema / unchanged player rows and price/sale / 50 unique weighted rewards / legacy and modern equip, unowned and invalid slot protection, old-client autosaves, admin removal/stale ownership, minimal staff wire appearance, private helper grants');
