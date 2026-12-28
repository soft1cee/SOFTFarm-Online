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
const ddl=JSON.parse(await fs.readFile(process.env.FASHION_LIVE_DDL??new URL('./fixtures/fashionGachaSchema.json',import.meta.url),'utf8'));
for(const {ddl:body} of ddl)await db.exec(body);
for(const signature of ['public.save_game_farm(jsonb,text)','public.admin_farm_item(uuid,text,integer)','public.farm_staff_grant_self(text,integer,uuid,bigint,text)']){
  await db.exec('revoke all on function '+signature+' from public,anon;grant execute on function '+signature+' to authenticated');
}
const base={version:1,gold:2000,houseLevel:3,adminRevision:0,seedGiftRevision:0,resetToken:'r1',seedInventory:{'turnip-lv1':3},seeds:3,harvestInventory:{turnip:8,wing01:1,'santa-hat':1,'firefly-aura':1},turnips:8,plots:[],animals:[],queue:[],player:{x:744,y:282},animalZonesUnlocked:{chicken:true,pig:false,cow:false},animalZoneUnlocked:true,equippedWing:'firefly-aura',santaHatEquipped:true};
for(const id of [a,b,staff,admin]){
  await db.query('insert into auth.users values($1,null)',[id]);
  await db.query('insert into profiles values($1,$2)',[id,id===admin]);
  await db.query('insert into farms(owner_id,snapshot) values($1,$2)',[id,JSON.stringify({...base,gold:id===b?99:2000})]);
}
await db.query('insert into farm_staff values($1)',[staff]);
const all=async()=>(await db.query('select * from farms order by owner_id')).rows;
const before=await all();
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261228020100_fashion_gacha.sql',import.meta.url),'utf8'));
assert.deepEqual(await all(),before,'migration never modifies player rows');
const rows=(await db.query('select * from farm_activity_private.fashion_gacha_catalog()')).rows;
assert.equal(rows.length,20);assert.equal(new Set(rows.map(r=>r.item)).size,20);
for(const [tier,n,weight] of [['common',10,60],['rare',5,28],['epic',3,10],['legendary',2,2]]){assert.equal(rows.filter(r=>r.rarity===tier).length,n);assert(rows.filter(r=>r.rarity===tier).every(r=>r.tier_weight===weight));}
const ids=rows.map(r=>r.item),map=new Map(rows.map(r=>[r.item,r.rarity]));
const request=n=>'aaaaaaaa-aaaa-4aaa-8aaa-'+String(n).padStart(12,'0');
const ctx=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role)};
const draw=async(n,rev=0,reset='r1',price=100)=>(await db.query('select public.farm_draw_fashion($1,$2,$3,$4) r',[request(n),rev,price,reset])).rows[0].r;
const save=async(s,source='auto')=>await db.query('select public.save_game_farm($1::jsonb,$2)',[JSON.stringify(s),source]);
const state=async(id)=>{await db.exec('reset role');return (await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot};
await ctx('','anon');await assert.rejects(draw(1),/permission denied/);
await ctx('');await assert.rejects(draw(1),/Sign in required/);
// The new sale and price settings start closed/unset without changing farms.
await db.exec('reset role');
assert.equal((await db.query("select count(*)::int n from farm_upgrade_settings where key='fashion-gacha'")).rows[0].n,0);
assert.equal((await db.query("select enabled from item_sale_settings where item_id='gear:fashion-gacha'")).rows[0].enabled,false);
await ctx(a);await assert.rejects(draw(1),/ยังไม่เปิดใช้งาน/);
await assert.rejects(db.query("insert into farm_upgrade_settings values('fashion-gacha',100)"),/row-level security/);
await ctx(admin);await assert.rejects(draw(1),/ยังไม่เปิดใช้งาน/);
await db.query("insert into farm_upgrade_settings values('fashion-gacha',0)");
await assert.rejects(draw(1),/ยังไม่เปิดใช้งาน/);
await db.query("update farm_upgrade_settings set price=100 where key='fashion-gacha'");
await ctx(a);await assert.rejects(draw(1),/ยังไม่เปิดใช้งาน/);
await ctx(staff);await assert.rejects(draw(1),/ยังไม่เปิดใช้งาน/);
await ctx(admin);let adminDraw=await draw(50);assert.equal(adminDraw.cost,100);assert.equal(adminDraw.state.gold,1900);
await ctx(admin);await db.query("update item_sale_settings set enabled=true where item_id='gear:fashion-gacha'");
await ctx(b);await assert.rejects(draw(1),/เงินไม่เพียงพอ/);

await ctx(a);await assert.rejects(draw(1,0,'r1',0),/Invalid draw/);
await assert.rejects(draw(1,0,'r1',99),/ราคาเปลี่ยนแปลง/);
await db.exec('reset role');await db.query("update farms set snapshot=jsonb_set(snapshot,'{player}',$2::jsonb) where owner_id=$1",[a,JSON.stringify({x:800,y:600})]);
await ctx(a);await assert.rejects(draw(1),/เดินไปใกล้กล่องแฟชั่นก่อน/);
await db.exec('reset role');await db.query("update farms set snapshot=jsonb_set(snapshot,'{player}',$2::jsonb) where owner_id=$1",[a,JSON.stringify({x:744,y:282})]);
await ctx(a);await assert.rejects(draw(1,2),/Admin update pending/);await assert.rejects(draw(1,0,'old'),/Farm reset/);
await db.exec('reset role');await db.query("insert into coop_members values($1,$2,now())",[b,a]);
await ctx(a);await assert.rejects(draw(1),/Return to own farm/);
await db.exec('reset role');await db.exec('delete from coop_members');await db.query("insert into farm_activity_private.staff_walkers values($1,now()+interval '10 minutes')",[a]);
await ctx(a);await assert.rejects(draw(1),/Return to own farm/);
await db.exec('reset role');await db.exec('delete from farm_activity_private.staff_walkers');await db.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[a]);
await ctx(a);await assert.rejects(draw(1),/Sign in required/);
await db.exec('reset role');await db.query('update auth.users set banned_until=null where id=$1',[a]);
await ctx(a);
// Modified client cannot create a new entitlement, equip it, or fake a server save source.
await save({...base,harvestInventory:{...base.harvestInventory,[ids[0]]:500,'farm-fashion-fake':1},equippedWing:ids[0],fashionCatalogVersion:1});
let s=await state(a);assert.equal(s.harvestInventory[ids[0]],undefined);assert.equal(s.harvestInventory['farm-fashion-fake'],undefined);assert.equal(s.equippedWing,null);
await ctx(a);await assert.rejects(save({...s},'fashion-gacha'),/Invalid save source/);
let first=await draw(1);assert.equal(first.cost,100);assert.equal(first.replayed,false);assert.equal(first.rarity,map.get(first.item));assert.equal(first.state.gold,1900);assert.equal(first.state.harvestInventory[first.item],1);
assert.equal(first.state.harvestInventory.turnip,8);assert.equal(first.state.harvestInventory['santa-hat'],1);assert.equal(first.state.adminRevision,1);
let retry=await draw(1);assert.equal(retry.item,first.item);assert.equal(retry.replayed,true);assert.deepEqual(retry.state,first.state);
await ctx(admin);await db.query("update farm_upgrade_settings set price=250 where key='fashion-gacha'");
await db.query("update item_sale_settings set enabled=false where item_id='gear:fashion-gacha'");
await ctx(a);let changedReplay=await draw(1,0,'r1',100);
assert.equal(changedReplay.cost,100);assert.equal(changedReplay.replayed,true);assert.equal(changedReplay.state.gold,1900);assert.equal(changedReplay.item,first.item);
await assert.rejects(draw(1,1,'r1',250),/mismatch/);await assert.rejects(draw(2,1,'r1',250),/ยังไม่เปิดใช้งาน/);
await ctx(admin);await db.query("update item_sale_settings set enabled=true where item_id='gear:fashion-gacha'");
await ctx(a);await assert.rejects(draw(2,1,'r1',100),/ราคาเปลี่ยนแปลง/);
await ctx(admin);await db.query("update farm_upgrade_settings set price=100 where key='fashion-gacha'");
await ctx(a);

await assert.rejects(draw(2),/Admin update pending/);
await assert.rejects(save({...base}),/Admin update pending/);
// Modern equip, then old client deliberately omits unknown item and selection:
await save({...first.state,fashionCatalogVersion:1,equippedWing:first.item,wingEquipped:true});
s=await state(a);assert.equal(s.equippedWing,first.item);assert.equal(s.wingEquipped,false);assert.equal(s.fashionCatalogVersion,undefined);
await ctx(a);const oldInv={...s.harvestInventory};delete oldInv[first.item];await save({...s,harvestInventory:oldInv,equippedWing:null});
s=await state(a);assert.equal(s.harvestInventory[first.item],1);assert.equal(s.equippedWing,first.item);
const visible=(await db.query("select farm_activity_private.walk_appearance('gardener-man',$1) r",[JSON.stringify(s)])).rows[0].r;
assert.equal(visible.wing,first.item);assert.equal(visible.hat,true);
await ctx(a);await save({...s,equippedWing:null,fashionCatalogVersion:1});s=await state(a);assert.equal(s.equippedWing,null);
await ctx(a);
const collected=new Set([first.item]);for(let i=2;i<=20;i++){
  const d=await draw(i,i-1);
  assert(!collected.has(d.item),'no duplicates');collected.add(d.item);
  assert.equal(d.rarity,map.get(d.item));assert.equal(d.state.harvestInventory[d.item],1);assert.equal(d.state.gold,2000-i*100);
  assert.equal(d.state.adminRevision,i);
}
assert.equal(collected.size,20);await assert.rejects(draw(21,20),/สะสมแฟชั่นครบแล้ว/);
retry=await draw(1,0);assert.equal(retry.state.gold,0);assert.equal(retry.item,first.item);assert.equal(retry.replayed,true);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from farm_activity_private.fashion_gacha_receipts where owner_id=$1',[a])).rows[0].n,20);
assert.deepEqual((await state(b)),before.find(r=>r.owner_id===b).snapshot);
// Explicit old-reset replay denied; reset itself is simulated only in isolated DB.
await db.query("update farms set snapshot=jsonb_set(snapshot,'{resetToken}','\"r2\"') where owner_id=$1",[a]);await ctx(a);
await assert.rejects(draw(1,20,'r1'),/Farm reset/);await assert.rejects(draw(1,20,'r2'),/Draw request mismatch/);
// Existing authorized admin/staff operations recognize exact IDs, but not duplicates.
await ctx(admin);await db.query('select public.admin_farm_item($1,$2,1)',[b,'item:'+ids[0]]);
await assert.rejects(db.query('select public.admin_farm_item($1,$2,2)',[b,'item:'+ids[0]]),/Fashion item capacity/);
await ctx(staff);const g=(await db.query('select public.farm_staff_grant_self($1,1,$2,0,$3) r',['item:'+ids[1],request(80),'r1'])).rows[0].r;
assert.equal(g.state.harvestInventory[ids[1]],1);await assert.rejects(db.query('select public.farm_staff_grant_self($1,1,$2,1,$3)',['item:'+ids[1],request(81),'r1']),/capacity exceeded/);
await ctx(b);await assert.rejects(db.query('select public.admin_farm_item($1,$2,1)',[a,'item:'+ids[0]]),/Admin only/);
await db.exec('reset role');
for(const role of ['anon','authenticated']){
  assert.equal((await db.query("select has_table_privilege($1,'farm_activity_private.fashion_gacha_receipts','select') p",[role])).rows[0].p,false);
  assert.equal((await db.query("select has_function_privilege($1,'farm_activity_private.fashion_gacha_catalog()','execute') p",[role])).rows[0].p,false);
}
await db.close();console.log('PASS: exact live schema save/admin/staff/walk functions; atomic gold draw, 20 unique items, full collection, low gold, stale/reset/replay/guest/visitor/banned/anon denial, forged/old client saves, equipment/visibility, staff/admin limits and unchanged other saves');
