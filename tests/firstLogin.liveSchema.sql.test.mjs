// Optional schema-only regression: capture pg_get_functiondef for save_game_farm
// and its private quota/pen/plot revision helpers. Never export player rows.
// FIRST_LOGIN_SCHEMA_FILE must point to that SQL fixture; PGlite stays local.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
assert.ok(process.env.FIRST_LOGIN_SCHEMA_FILE,'Supply the current schema-only definition fixture');
const db=new PGlite();
const owner='11111111-1111-4111-8111-111111111111',peer='22222222-2222-4222-8222-222222222222';
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema farm_activity_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.farms(owner_id uuid primary key,snapshot jsonb not null,updated_at timestamptz default now());
create table public.coop_rooms(owner_id uuid primary key);
`);
await db.exec((await fs.readFile(process.env.FIRST_LOGIN_SCHEMA_FILE,'utf8')).replace(/^\uFEFF/,''));
await db.exec(`create trigger stamp before insert or update of snapshot on public.farms for each row execute function farm_activity_private.stamp_plot_revision();
revoke all on function public.save_game_farm(jsonb,text) from public,anon;
grant execute on function public.save_game_farm(jsonb,text) to authenticated;`);
const original={version:1,gold:917,houseLevel:3,resetToken:'r9',adminRevision:4,harvestRevision:7,bulkPurchaseRevision:8,seedGiftRevision:9,harvestInventory:{'wing01':2,'firefly-aura':1,'sakura-wings':2,'star-halo':3,'santa-hat':1},animalZonesUnlocked:{chicken:true,pig:false,cow:false},plots:[{col:1,row:1,tilled:true,tilledBy:owner}]};
await db.query('insert into farms(owner_id,snapshot) values($1,$2::jsonb)',[owner,JSON.stringify(original)]);
const read=async()=>{await db.exec('reset role');return (await db.query('select owner_id,snapshot,updated_at from farms order by owner_id')).rows;};
const before=await read();
const def=async()=> (await db.query("select pg_get_functiondef('public.save_game_farm(jsonb,text)'::regprocedure) d")).rows[0].d;
const oldDef=await def();
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261228002000_idempotent_first_farm.sql',import.meta.url),'utf8'));
assert.deepEqual(await read(),before,'applying migration never touches rows');
const replacement="\n  if source='initial-farm' and old_state is not null then return; end if;";
assert.equal((await def()).replace(/\r\n/g,'\n').replace(replacement,''),oldDef.replace(/\r\n/g,'\n'),'all previous function text and guards unchanged');
const as=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role)};
const save=(state,source='initial-farm')=>db.query('select public.save_game_farm($1::jsonb,$2)',[JSON.stringify(state),source]);
await as(owner);await save({version:1,gold:250,plots:[]});
assert.deepEqual(await read(),before,'delayed first-world retry cannot overwrite canonical state');
await as(owner);await assert.rejects(()=>save({...original,seedGiftRevision:8},'normal'),/Seed gift update pending/i);
await as(owner);await assert.rejects(()=>save({...original,adminRevision:3},'normal'),/Admin update pending/i);
await as(owner);await assert.rejects(()=>save({...original,resetToken:'stale'},'normal'),/Farm reset/i);
await as(owner);await save({...original,gold:918,harvestInventory:{'firefly-aura':99,'sakura-wings':99,'star-halo':99,'wing01':99},plots:[...original.plots,{col:2,row:2,tilled:true,tilledBy:owner}]},'normal');
const row=(await read())[0].snapshot;
assert.equal(row.gold,918);
assert.equal(row.seedGiftRevision,9);assert.equal(row.harvestRevision,7);assert.equal(row.bulkPurchaseRevision,8);
assert.equal(row.harvestInventory['firefly-aura'],1);assert.equal(row.harvestInventory['sakura-wings'],2);assert.equal(row.harvestInventory['star-halo'],3);assert.equal(row.harvestInventory['wing01'],2);
assert.equal(row.plotRevision,before[0].snapshot.plotRevision+1);
await as(peer);await save({version:1,gold:250,plots:[],harvestInventory:{}});
const rows=await read();assert.equal(rows.length,2);assert.equal(rows[1].snapshot.gold,250);assert.equal(rows[1].snapshot.plotRevision,0);
await as(owner,'anon');await assert.rejects(()=>save({version:1,gold:0,plots:[]}),/permission denied/i);
await as('');await assert.rejects(()=>save({version:1,gold:0,plots:[]}),/invalid save/i);
console.log('PASS: exact live function guard text, zero migration row changes, stale duplicate no-op, seed gift/admin/reset guards, cosmetic/revision invariants and fresh world, authenticated only.');
await db.close();
