import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const me='11111111-1111-4111-8111-111111111111';
await db.exec(`create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create role anon; create role authenticated;
create table public.farms(owner_id uuid primary key,snapshot jsonb not null,updated_at timestamptz default now());
create table public.item_sale_settings(item_id text,enabled boolean);
create table public.farm_upgrade_settings(key text,price integer);
`);
const old=await fs.readFile(new URL('../supabase/migrations/20261226000100_rain_and_auto_fishing.sql',import.meta.url),'utf8');
await db.exec(old.slice(old.indexOf('CREATE OR REPLACE FUNCTION public.farm_fishing')));
await db.exec('revoke all on function public.farm_fishing(text,numeric,numeric) from public,anon; grant execute on function public.farm_fishing(text,numeric,numeric) to authenticated;');
const ddl=await fs.readFile(new URL('../supabase/migrations/20261228003000_expanded_fishing_pond.sql',import.meta.url),'utf8');
const base={version:1,gold:1000,houseLevel:2,plots:[{col:4,row:10}],harvestInventory:{'wooden-rod':1,'fishing-bait':3},seedInventory:{},player:{x:1184,y:832},adminRevision:3};
await db.query('insert into public.farms(owner_id,snapshot) values($1,$2)',[me,JSON.stringify(base)]);
const before=(await db.query('select snapshot from farms')).rows[0].snapshot;
await db.exec(ddl);await db.exec(ddl);
assert.deepEqual((await db.query('select snapshot from farms')).rows[0].snapshot,before,'migration never changes player rows');
const cast=async(x,y,ok,px=x,py=y)=>{
  const start={...base,player:{x:px,y:py}};
  await db.query('update farms set snapshot=$1',[JSON.stringify(start)]);
  await db.exec("set request.jwt.claim.sub='"+me+"'");
  if(ok){
    const res=(await db.query("select public.farm_fishing('cast',$1,$2) as r",[x,y])).rows[0].r;
    assert.equal(res.state.harvestInventory['fishing-bait'],2);
    assert.deepEqual(res.state.plots,base.plots);
    assert.equal(res.state.adminRevision,4);
    assert(res.state.fishingReadyAt>Date.now());
  }else{
    await assert.rejects(db.query("select public.farm_fishing('cast',$1,$2)",[x,y]));
    assert.deepEqual((await db.query('select snapshot from farms')).rows[0].snapshot,start);
  }
};
for(const [x,y] of [[1184,832],[1184,1250],[980,792],[1390,792]])await cast(x,y,true);
for(const [x,y] of [[1184,592],[1184,1056],[816,300],[1184,1400]])await cast(x,y,false);
await cast(1184,832,false,816,300);
assert.equal((await db.query("select has_function_privilege('anon','public.farm_fishing(text,numeric,numeric)','execute') as x")).rows[0].x,false);
await db.close();
console.log('PASS: actual PostgreSQL fishing RPC migration leaves saves unchanged; correct bridge/shore casts debit exactly one bait; rejects water/distant/stale-position casts, retains anon denial and safely repeats migration');
