// Embedded PostgreSQL test using the actual pre-migration save and coop RPC DDL.
// Supply QUOTA_SAVE_DDL and QUOTA_COOP_DDL from an authorized schema-only read.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const actor='11111111-1111-4111-8111-111111111111',host='22222222-2222-4222-8222-222222222222',host2='33333333-3333-4333-8333-333333333333';
await db.exec(`
create role anon;create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.farms(owner_id uuid primary key references auth.users,snapshot jsonb not null,updated_at timestamptz default now());
grant select on public.farms to authenticated;
create table public.coop_rooms(owner_id uuid primary key,allowed_tools text[]);
create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);
create table public.friend_requests(sender_id uuid,recipient_id uuid,status text);
create table public.crop_level_settings(crop_id text,level int,growth_minutes numeric,yield_multiplier numeric,seed_price int);
create table public.item_sale_settings(item_id text primary key,enabled boolean not null);
create table public.farm_upgrade_settings(key text primary key,price int not null);
create table public.santa_hat_draws(player_id uuid primary key references auth.users(id),winter_round bigint not null);
create function public.coop_growth_percent(target uuid) returns numeric language sql stable as $$select 0::numeric$$;
create function public.farm_growth_clock(ms numeric) returns numeric language sql stable as $$select ms$$;
create schema farm_activity_private;revoke all on schema farm_activity_private from public,anon,authenticated;
create function farm_activity_private.pen_flags(value jsonb) returns jsonb language sql immutable set search_path='' as $$
select jsonb_build_object('chicken',coalesce(value->'animalZonesUnlocked'->>'chicken',value->>'animalZoneUnlocked','false')='true','pig',coalesce(value->'animalZonesUnlocked'->>'pig','false')='true','cow',coalesce(value->'animalZonesUnlocked'->>'cow','false')='true')$$;
`);
if(!process.env.QUOTA_SAVE_DDL||!process.env.QUOTA_COOP_DDL)throw Error('Provide exact pre-migration DDL for current deployed functions');
await db.exec(await fs.readFile(process.env.QUOTA_SAVE_DDL,'utf8'));
await db.exec(await fs.readFile(process.env.QUOTA_COOP_DDL,'utf8'));
await db.exec('revoke all on function public.save_game_farm(jsonb,text),public.coop_act(uuid,text,integer,integer,text,text) from public,anon;grant execute on function public.save_game_farm(jsonb,text),public.coop_act(uuid,text,integer,integer,text,text) to authenticated;');
const coords=[];for(let row=10;row<=20;row++)if(row!==13&&row!==17)for(let col=4;col<=16;col++)if(col!==10)coords.push({col,row});
const plant=(i,owner=actor)=>({...coords[i],tilled:true,tilledBy:owner,plantedBy:owner,plantedAt:1680000000000+i,wateredAt:1680000000000+i,cropId:'turnip',cropLevel:1});
const empty=(i,owner)=>({...coords[i],tilled:true,tilledBy:owner,plantedAt:null,wateredAt:null,cropId:null,cropLevel:null});
const base={version:1,gold:9999,level:10,exp:10,seeds:100,turnips:0,seedInventory:{'turnip-lv1':100},harvestInventory:{egg:8},hoeId:'diamond',hoeUses:500,hoeInventory:['stone','diamond'],hoeCharges:{stone:25,iron:0,diamond:500},houseLevel:1,plots:[],resetToken:'r1',adminRevision:3,animalZoneUnlocked:true,animalZonesUnlocked:{chicken:true,pig:false,cow:false},animalPenPurchasedAt:{chicken:'2026-12-26T16:00:00Z'},harvestRevision:2,animals:[],queue:[],player:{x:800,y:300}};
const homePlots=Array.from({length:18},(_,i)=>plant(i));
for(const [id,plots,house] of [[actor,homePlots,1],[host,Array.from({length:20},(_,i)=>empty(i,host)),5],[host2,Array.from({length:20},(_,i)=>empty(i,host2)),5]]){
  await db.query('insert into auth.users values($1,null)',[id]);
  await db.query('insert into farms(owner_id,snapshot) values($1,$2::jsonb)',[id,JSON.stringify({...base,houseLevel:house,plots})]);
}
for(const id of [host,host2]){
  await db.query("insert into coop_rooms values($1,array['hoe','seed','water','harvest'])",[id]);
  await db.query('insert into coop_members values($1,$2,now())',[id,actor]);
  await db.query("insert into friend_requests values($1,$2,'accepted')",[actor,id]);
}
await db.exec("insert into crop_level_settings values('turnip',1,3,2,10)");
const all=async()=>(await db.query('select owner_id,snapshot,updated_at from farms order by owner_id')).rows;
const before=await all();
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261226173000_global_plot_quota.sql',import.meta.url),'utf8'));
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261226173800_bulk_shop_purchase.sql',import.meta.url),'utf8'));
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261226174000_santa_wing01_reward.sql',import.meta.url),'utf8'));
assert.deepEqual(await all(),before,'three migrations must not alter any existing player snapshot');
const as=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role);};
const get=async(id)=>(await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot;
const act=async(target,action,i)=>{const {col,row}=coords[i];return (await db.query("select public.coop_act($1,$2,$3,$4,'turnip-lv1','diamond') result",[target,action,col,row])).rows[0].result};
const quota=async(map=actor)=>(await db.query('select public.farm_plot_quota($1) result',[map])).rows[0].result;
const save=async(state)=>db.query("select public.save_game_farm($1::jsonb,'session')",[JSON.stringify(state)]);
const check=msg=>console.log('PASS:',msg);
await as(actor);assert.deepEqual(await quota(host),{limit:18,otherTilled:18,otherPlanted:18});assert.deepEqual(await quota(),{limit:18,otherTilled:0,otherPlanted:0});
await assert.rejects(act(host,'hoe',20),/18.*รวมทุกฟาร์ม/);await assert.rejects(act(host,'seed',0),/18.*รวมทุกฟาร์ม/);
assert.equal((await get(actor)).hoeUses,500);assert.equal((await get(actor)).seedInventory['turnip-lv1'],100);
check('level 1 global cap blocks 19th in Co-op even though host house is level 5; no charge or seed loss');
for(const [house,lim,start] of [[2,24,20],[3,30,26],[4,36,32]]){
  await db.exec('reset role');await db.query("update farms set snapshot=jsonb_set(snapshot,'{houseLevel}',to_jsonb($2::int)) where owner_id=$1",[actor,house]);
  await as(actor);
  for(let i=start;i<start+6;i++)await act(host,'hoe',i);
  // Plant on the cells just tilled, preserving plantedBy and tilledBy quotas.
  for(let i=start;i<start+6;i++)await act(host,'seed',i);
  const q=await quota();assert.equal(q.limit,lim);assert.equal(q.otherTilled,lim-18);assert.equal(q.otherPlanted,lim-18);
  await assert.rejects(act(host2,'hoe',20),new RegExp(lim+'.*รวมทุกฟาร์ม'));
  await assert.rejects(act(host2,'seed',0),new RegExp(lim+'.*รวมทุกฟาร์ม'));
  let state=await get(actor);
  await assert.rejects(save({...state,plots:[...state.plots,plant(18)]}),/Plot quota exceeded/);
  check('house '+house+' supports '+lim+' TOTAL tilled/planted; blocks further allocations in third map and own save');
}
await db.exec('reset role');await db.query("update farms set snapshot=jsonb_set(snapshot,'{houseLevel}','5'::jsonb) where owner_id=$1",[actor]);await as(actor);assert.equal((await quota()).limit,36);await assert.rejects(act(host2,'seed',0),/36.*รวมทุกฟาร์ม/);check('house 5 retains level 4 cap of 36, no invented 42');
await db.exec('reset role');await db.query("update farms set snapshot=jsonb_set(snapshot,'{houseLevel}','1'::jsonb) where owner_id=$1",[actor]);await as(actor);
const over=await get(actor);const watered=structuredClone(over);watered.plots[0].wateredAt+=123;
await save(watered);const persisted=await get(actor);assert.equal(persisted.plots.length,18);assert.equal(persisted.plots[0].wateredAt,watered.plots[0].wateredAt);
assert.deepEqual(persisted.animalPenPurchasedAt,base.animalPenPurchasedAt);assert.equal(persisted.harvestRevision,2);
await assert.rejects(save({...persisted,plots:[...persisted.plots.slice(1),plant(19)]}),/Plot quota exceeded/);
await save({...persisted,plots:persisted.plots.slice(1)});
assert.equal((await get(actor)).plots.length,17);assert.equal((await quota()).otherPlanted,18);
check('old over-cap farms are not reset: water, harvest/decrease remain possible; no replacement allocation while over cap');
const current=await get(actor);
await assert.rejects(save({...current,plots:[...current.plots,plant(30,host)]}),/Plot ownership changed/);
check('a direct save cannot assign new plot ownership to another account');
// Verify these two independently implemented migrations compose safely.
const purchaseBefore=await get(actor);
const receipt='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const buy=async()=> (await db.query('select public.farm_buy_bulk($1,25,10,$2,$3,$4) result',['turnip-lv1',receipt,purchaseBefore.adminRevision,'r1'])).rows[0].result;
const purchased=await buy();assert.equal(purchased.gold,purchaseBefore.gold-250);
assert.equal(purchased.seedInventory['turnip-lv1'],purchaseBefore.seedInventory['turnip-lv1']+25);
assert.deepEqual(purchased.plots,purchaseBefore.plots);assert.deepEqual(await buy(),purchased);
await save({...purchased,player:{x:900,y:300},bulkPurchaseRevision:999,harvestRevision:999});
const combined=await get(actor);assert.deepEqual(combined.plots,purchased.plots);assert.equal(combined.bulkPurchaseRevision,purchased.bulkPurchaseRevision);assert.equal(combined.harvestRevision,2);assert.deepEqual(combined.animalPenPurchasedAt,base.animalPenPurchasedAt);
check('bulk and quota migrations work together: purchase idempotent, existing plots and revision markers preserved');
await as('','anon');await assert.rejects(quota(),/permission denied/);
check('anonymous quota is denied, no player rows mutated by migration');
await db.close();
