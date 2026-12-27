import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const owner='11111111-1111-4111-8111-111111111111',guest='22222222-2222-4222-8222-222222222222';
await db.exec(`
create role anon;create role authenticated;
create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.farms(owner_id uuid primary key,snapshot jsonb not null,updated_at timestamptz default now());
create table public.coop_rooms(owner_id uuid primary key,allowed_tools text[]);
create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);
create table public.friend_requests(sender_id uuid,recipient_id uuid,status text);
create table public.crop_level_settings(crop_id text,level int,growth_minutes numeric,yield_multiplier numeric,primary key(crop_id,level));
create schema farm_activity_private;
create function farm_activity_private.plot_usage(uuid,uuid) returns table(tilled int,planted int) language sql as $$select 0,0$$;
create function farm_activity_private.plot_limit(jsonb) returns int language sql as $$select 36$$;
create function farm_activity_private.quota_for(uuid,uuid,jsonb) returns jsonb language sql as $$select '{"otherTilled":0,"otherPlanted":0,"limit":36}'::jsonb$$;
create function public.coop_growth_percent(uuid) returns numeric language sql as $$select 20::numeric$$;
create function public.farm_growth_clock(ms numeric) returns numeric language sql immutable as $$select ms$$;
grant select on public.farms to authenticated;
`);
const read=async(name)=>fs.readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
if(process.env.PLOT_LIVE_DDL)await db.exec(await fs.readFile(process.env.PLOT_LIVE_DDL,'utf8'));
else{
  const legacy=await read('20261224000300_admin_and_crop_thieves.sql');
  await db.exec(legacy.slice(legacy.indexOf('create or replace function public.coop_act('),legacy.indexOf('create or replace function public.require_farm_admin()')));
  const harvest=await read('20261226171000_coop_harvest_batch.sql');
  await db.exec(harvest.slice(0,harvest.indexOf('-- Reserved server-origin marker')));
  await db.exec(await read('20261227145200_coop_water_batch.sql'));
}
await db.exec("grant execute on function public.coop_act(uuid,text,integer,integer,text,text),public.coop_harvest_batch(uuid,jsonb,text),public.coop_water_batch(uuid,jsonb,text) to authenticated");
const base={version:1,resetToken:'r1',gold:500,adminRevision:0,seedInventory:{'turnip-lv1':12},harvestInventory:{turnip:0,egg:4},hoeInventory:['stone'],hoeId:'stone',hoeCharges:{stone:25},plots:[]};
for(const id of [owner,guest]){
  await db.query('insert into auth.users values($1,null)',[id]);await db.query('insert into farms(owner_id,snapshot) values($1,$2::jsonb)',[id,JSON.stringify(base)]);
}
await db.query("insert into coop_rooms values($1,array['hoe','seed','water','harvest'])",[owner]);
await db.query('insert into coop_members values($1,$2,now())',[owner,guest]);
await db.query("insert into friend_requests values($1,$2,'accepted')",[owner,guest]);
await db.exec("insert into crop_level_settings values('turnip',1,0,2)");
const get=async(id)=> (await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot;
await db.exec(await read('20261227151400_plot_revision.sql'));
assert.deepEqual(await get(owner),base,'migration leaves old records unchanged');
const as=async(id)=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')};
const act=async(tool,col)=>(await db.query('select public.coop_act($1,$2,$3,10,$4,$5) r',[owner,tool,col,'turnip-lv1','stone'])).rows[0].r;
const batch=async(name,items)=>(await db.query('select public.'+name+'($1,$2::jsonb,$3) r',[owner,JSON.stringify(items),'r1'])).rows[0].r;
await as(owner);
let r=await act('hoe',4); assert.equal(r.plotRevision,1);assert.equal(r.actor.plotRevision,1);
r=await act('seed',4);assert.equal(r.plotRevision,2);assert.equal(r.actor.plotRevision,2);
let i={col:4,row:10,plantedAt:r.plots.find(p=>p.col===4).plantedAt};
if(r.plots.find(p=>p.col===4).wateredAt!==null){await db.exec('reset role');await db.query("update farms set snapshot=jsonb_set(snapshot,'{plots,0,wateredAt}','null'::jsonb) where owner_id=$1",[owner]);await as(owner);}
const before=await get(owner);r=await batch('coop_water_batch',[i]);assert.equal(r.plotRevision,before.plotRevision+1);assert.equal((await get(owner)).plotRevision,r.plotRevision);
let replay=await batch('coop_water_batch',[i]);assert.equal(replay.plotRevision,r.plotRevision);
r=await batch('coop_harvest_batch',[i]);assert.equal(r.plotRevision,replay.plotRevision+1);assert.equal(r.actor.plotRevision,r.plotRevision);
assert.equal(r.actor.harvestInventory.turnip,2);
replay=await batch('coop_harvest_batch',[i]);assert.equal(replay.plotRevision,r.plotRevision);assert.equal(replay.actor.harvestInventory.turnip,2);
console.log('PASS host till/seed/water/harvest returns exact monotonically increasing revision; duplicates never bump or award twice');
await db.exec('reset role');let prior=await get(owner);
await db.query("update farms set snapshot=snapshot||'{\"plotRevision\":999999,\"gold\":501}'::jsonb where owner_id=$1",[owner]);assert.equal((await get(owner)).plotRevision,prior.plotRevision);
await as(guest);r=await act('hoe',5);assert.equal(r.plotRevision,prior.plotRevision+1);assert.equal(r.actor.plotRevision,0);
r=await act('seed',5);assert.equal(r.plotRevision,prior.plotRevision+2);assert.equal(r.actor.plotRevision,0);
assert.equal((await get(owner)).plotRevision,r.plotRevision);
console.log('PASS forged/stale metadata ignored, guest actor revision independent of target map');
await db.close();
