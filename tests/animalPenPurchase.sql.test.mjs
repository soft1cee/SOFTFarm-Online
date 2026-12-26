// Embedded PostgreSQL integration test. No production data or credentials.
// Optional PEN_SAVE_FUNCTION_PATH loads the exact installed save_game_farm DDL
// captured from an authorized read-only schema inspection; otherwise use a
// fixture implementing its current authority checks.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const player='11111111-1111-4111-8111-111111111111',legacy='22222222-2222-4222-8222-222222222222',low='33333333-3333-4333-8333-333333333333',poor='44444444-4444-4444-8444-444444444444',banned='55555555-5555-4555-8555-555555555555',cow='66666666-6666-4666-8666-666666666666';
await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.farms(owner_id uuid primary key references auth.users,snapshot jsonb not null,updated_at timestamptz default now());
grant select,insert,update on public.farms to authenticated;
create table public.item_sale_settings(item_id text primary key,enabled boolean not null);
create table public.coop_rooms(owner_id uuid primary key);
create schema farm_activity_private;
revoke all on schema farm_activity_private from public,anon,authenticated;
`);
const fixture=`
create or replace function public.save_game_farm(state jsonb, source text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); old_state jsonb;
begin
  if me is null or state->>'version' is distinct from '1' then raise exception 'Invalid save'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  select snapshot into old_state from public.farms where owner_id=me for update;
  if coalesce((old_state->>'adminRevision')::bigint,0)<>coalesce((state->>'adminRevision')::bigint,0) then raise exception 'Admin update pending'; end if;
  if old_state->>'resetToken' is distinct from state->>'resetToken' then raise exception 'Farm reset. Reload required.'; end if;
  if old_state is not null and exists(select 1 from public.coop_rooms where owner_id=me) then
    state:=jsonb_set(state,'{plots}',coalesce(old_state->'plots','[]'::jsonb));
  end if;
  state:=state||jsonb_build_object('houseLevel',coalesce((old_state->>'houseLevel')::int,1));
  state:=state||jsonb_build_object('saveSource',source);
  insert into public.farms(owner_id,snapshot,updated_at) values(me,state,now())
  on conflict(owner_id) do update set snapshot=excluded.snapshot,updated_at=excluded.updated_at;
end $$;
`;
await db.exec(process.env.PEN_SAVE_FUNCTION_PATH?await fs.readFile(process.env.PEN_SAVE_FUNCTION_PATH,'utf8'):fixture);
await db.exec('revoke all on function public.save_game_farm(jsonb,text) from public,anon; grant execute on function public.save_game_farm(jsonb,text) to authenticated;');
const base={version:1,gold:60000,level:5,exp:99,seeds:4,turnips:2,seedInventory:{'turnip-lv1':4},harvestInventory:{turnip:2,'chicken-feed':57},player:{x:800,y:300},plots:[{col:4,row:10,tilled:true,plantedAt:null}],animals:[],queue:[],houseLevel:2,animalZonesUnlocked:{chicken:false,pig:false,cow:false},animalZoneUnlocked:false,resetToken:'r1',adminRevision:3};
const seed=async(id,state)=>{await db.query('insert into auth.users(id) values($1)',[id]);await db.query('insert into farms(owner_id,snapshot) values($1,$2::jsonb)',[id,JSON.stringify(state)])};
await seed(player,base); const legacyState={...base,animalZoneUnlocked:true};delete legacyState.animalZonesUnlocked;await seed(legacy,legacyState);await seed(low,{...base,houseLevel:1});await seed(poor,{...base,gold:4999});await seed(banned,base);await seed(cow,{...base,houseLevel:3});
await db.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[banned]);
const all=async()=> (await db.query('select owner_id,snapshot,updated_at from farms order by owner_id')).rows;
const before=await all();
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261226165000_atomic_animal_pen_purchase.sql',import.meta.url),'utf8'));
assert.deepEqual(await all(),before,'Migration never updates an existing player row');
const as=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role)};
const get=async(id)=>(await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot;
const buy=async(kind,rev=3,reset='r1')=>(await db.query('select public.farm_purchase_animal_pen($1,$2,$3) state',[kind,rev,reset])).rows[0].state;
const save=async(state,source='session-uuid')=>db.query('select public.save_game_farm($1::jsonb,$2)',[JSON.stringify(state),source]);
const check=msg=>console.log('PASS:',msg);
check('migration leaves all existing data and timestamps unchanged');
await as(player);const bought=await buy('chicken');
assert.equal(bought.gold,55000);assert.deepEqual(bought.animalZonesUnlocked,{chicken:true,pig:false,cow:false});assert.equal(bought.adminRevision,4);
assert.equal(bought.animalZoneUnlocked,true);assert.ok(Date.parse(bought.animalPenPurchasedAt.chicken)>0);
for(const k of ['level','exp','seeds','turnips','seedInventory','harvestInventory','player','plots','animals','queue','houseLevel','resetToken'])assert.deepEqual(bought[k],base[k],k);
assert.deepEqual(await get(player),bought);check('atomic purchase: only expected gold, pen, revision and server timestamp changed');
assert.deepEqual(await buy('chicken',3),bought);assert.deepEqual(await buy('chicken',4),bought);check('retries with original or current revision never charge twice');
await assert.rejects(buy('chicken',4,'previous-reset'),/Farm reset/);await assert.rejects(buy('pig',3),/Admin update pending/);await assert.rejects(buy('invalid',4),/Invalid animal pen/);
await assert.rejects(save(base),/Admin update pending/);
await assert.rejects(save({...bought,animalZonesUnlocked:{chicken:false,pig:false,cow:false},animalZoneUnlocked:false}),/Pen state changed/);
await assert.rejects(save({...bought,animalZonesUnlocked:{chicken:true,pig:true,cow:false}}),/Pen state changed/);
await assert.rejects(db.query('update farms set snapshot=$1::jsonb where owner_id=$2',[JSON.stringify(base),player]),/permission denied/);
assert.deepEqual(await get(player),bought);check('stale revisions, downgrades, free unlocks and direct table writes are denied, no changes');
await save({...bought,gold:54990,animalZoneUnlocked:false,animalPenPurchasedAt:{chicken:'spoofed'},player:{x:900,y:300}});
let saved=await get(player);assert.equal(saved.gold,54990);assert.equal(saved.player.x,900);assert.deepEqual(saved.animalPenPurchasedAt,bought.animalPenPurchasedAt);assert.deepEqual(saved.animalZonesUnlocked,bought.animalZonesUnlocked);assert.equal(saved.animalZoneUnlocked,true);
await assert.rejects(save(saved,'admin-pen'),/Invalid save source/);check('ordinary autosave persists movement/other state and preserves authoritative purchase timestamp');
await db.exec('reset role');await db.query("insert into item_sale_settings values('animal:pig',false)");await as(player);
await assert.rejects(buy('pig',4),/ปิดขาย/);assert.deepEqual(await get(player),saved);
await db.exec('reset role');await db.query("delete from item_sale_settings where item_id='animal:pig'");await as(player);
const pig=await buy('pig',4);assert.equal(pig.gold,34990);assert.deepEqual(pig.animalZonesUnlocked,{chicken:true,pig:true,cow:false});assert.ok(pig.animalPenPurchasedAt.chicken&&pig.animalPenPurchasedAt.pig);
await assert.rejects(buy('cow',5),/ขั้น 3/);check('pig pricing, sale toggles, independent flags, cow house requirement');
await as(low);await assert.rejects(buy('chicken'),/ขั้น 2/);assert.equal((await get(low)).gold,60000);
await as(poor);await assert.rejects(buy('chicken'),/เหรียญไม่พอ/);assert.equal((await get(poor)).gold,4999);
await as(banned);await assert.rejects(buy('chicken'),/Sign in required/);
await as('','anon');await assert.rejects(buy('chicken'),/permission denied/);
check('failed purchase price/house/auth rules leave balance intact');
await as(legacy);const already=await buy('chicken');assert.deepEqual(already,legacyState);
await save({...already,animalZonesUnlocked:{chicken:true,pig:false,cow:false}});const legacySaved=await get(legacy);assert.equal(legacySaved.gold,60000);assert.equal(legacySaved.animalZonesUnlocked.chicken,true);
assert.ok(!legacySaved.animalPenPurchasedAt);check('legacy unlocked chicken remains unlocked without backfill or charge');
await as(cow);const cowBought=await buy('cow');assert.equal(cowBought.gold,10000);assert.deepEqual(cowBought.animalZonesUnlocked,{chicken:false,pig:false,cow:true});
assert.deepEqual(await buy('cow',3),cowBought);check('cow purchase correct and idempotent at house level 3');
await db.close();
