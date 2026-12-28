import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const host='11111111-1111-4111-8111-111111111111',guest='22222222-2222-4222-8222-222222222222',stranger='33333333-3333-4333-8333-333333333333';
await db.exec(
"create role anon;create role authenticated;create schema auth;create schema farm_activity_private;"+
"create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;"+
"create table auth.users(id uuid primary key,banned_until timestamptz);"+
"create table public.farms(owner_id uuid primary key,snapshot jsonb not null,updated_at timestamptz default now());"+
"create table public.coop_rooms(owner_id uuid primary key,allowed_tools text[]);create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);create table public.friend_requests(sender_id uuid,recipient_id uuid,status text);"+
"create table public.farm_staff(player_id uuid);create table public.crop_level_settings(crop_id text,level int,growth_minutes numeric,yield_multiplier numeric);"+
"create function public.coop_growth_percent(target uuid) returns integer language sql as $$select 20$$;"+
"create function public.farm_growth_clock(ms numeric) returns numeric language sql immutable as $$select ms+(floor(ms/3600000)*600000+least(600000,greatest(0,mod(ms,3600000)-900000)))/2$$;"+
"create table writes(id uuid);create function logwrites() returns trigger language plpgsql as $$begin insert into public.writes values(new.owner_id);return new;end$$;create trigger audit after update on public.farms for each row execute function logwrites();"
);
await db.exec(await fs.readFile('tests/fixtures/fieldClockHelpers.sql','utf8'));
await db.exec('create trigger farm_stamp_plot_revision before insert or update of snapshot on public.farms for each row execute function farm_activity_private.stamp_plot_revision()');
let ddl=await fs.readFile('tests/fixtures/fieldClockSchema.sql','utf8');ddl=ddl.replace(/\$function\$\s*(?=CREATE OR REPLACE)/g,'$function$;\n');
await db.exec(ddl);
await db.exec('grant execute on function public.coop_harvest_batch(uuid,jsonb,text),public.farm_plot_quota(uuid) to authenticated');
const get=async id=>(await db.query('select snapshot from public.farms where owner_id=$1',[id])).rows[0].snapshot;
const base={houseLevel:10,adminRevision:0,resetToken:'r1',gold:999,plots:[],seedInventory:{'turnip-lv1':2},seeds:2,harvestInventory:{turnip:8},turnips:8,hoeInventory:['stone'],hoeCharges:{stone:6},hoeId:'stone',hoeUses:6};
for(const id of [host,guest,stranger]){await db.query('insert into auth.users values($1,null)',[id]);await db.query('insert into farms(owner_id,snapshot) values($1,$2)',[id,base])}
await db.query("insert into coop_rooms values($1,array['hoe','seed','water','harvest'])",[host]);await db.query("insert into coop_members values($1,$2,now())",[host,guest]);await db.query("insert into friend_requests values($1,$2,'accepted')",[host,guest]);
const pre=await get(host);
for(const name of ['20261228034300_server_growth_clock','20261228034700_coop_field_batch'])await db.exec(await fs.readFile('supabase/migrations/'+name+'.sql','utf8'));
assert.deepEqual(await get(host),pre);
const as=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')};
const call=async(action,tiles,target=host,tok='r1')=>(await db.query('select public.coop_field_batch($1,$2,$3::jsonb,$4,$5,$6) result',[target,action,JSON.stringify(tiles),'turnip-lv1','stone',tok])).rows[0].result;
const tile=col=>({col,row:10});
await as(host);
const q=(await db.query('select public.farm_plot_quota($1) result',[host])).rows[0].result;
assert.equal(q.limit,36);assert.ok(q.serverNow>1e12);
const h=await call('hoe',[tile(4),tile(4),tile(5),tile(6),tile(7),tile(8),tile(9),tile(11)]);
assert.equal(h.applied.length,6);assert.equal(h.skipped.length,1);assert.equal(h.actor.hoeCharges.stone,0);assert.equal(h.quota.limit,36);assert.ok(h.serverNow>=q.serverNow);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from writes')).rows[0].n,1);
await as(host);
const s=await call('seed',[tile(4),tile(4),tile(5),tile(6),tile(11)]);
assert.equal(s.applied.length,2);assert.equal(s.actor.seedInventory['turnip-lv1'],0);assert.equal(s.actor.harvestInventory.turnip,8);
const repeat=await call('seed',[tile(4),tile(5)]);assert.equal(repeat.applied.length,0);
await assert.rejects(call('hoe',[tile(10)]),/Invalid field tile/);
await assert.rejects(call('seed',[tile(7)],host,'wrong'),/Farm reset/);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from writes')).rows[0].n,2);
await as(guest);const g=await call('hoe',[tile(11),tile(12)]);assert.equal(g.applied.length,2);assert.equal(g.actor.hoeCharges.stone,4);assert.equal(g.actor.plots.length,0);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from writes')).rows[0].n,4);
assert.equal((await get(host)).plots.length,8);
await as(stranger);await assert.rejects(call('hoe',[tile(13)]),/Action not allowed/);
await db.exec('reset role');
await db.exec("insert into public.crop_level_settings values('turnip',1,3,2)");
let immature=await get(host);
const now=Date.now();
const liveCrop={...tile(4),tilled:true,tilledBy:host,plantedBy:host,plantedAt:now,wateredAt:now,cropId:'turnip',cropLevel:1,growthRate:1};
immature.plots=[liveCrop];await db.query('update public.farms set snapshot=$2 where owner_id=$1',[host,immature]);
await as(host);
const harvest=async plantedAt=>(await db.query('select public.coop_harvest_batch($1,$2,$3) result',[host,JSON.stringify([{...tile(4),plantedAt}]),'r1'])).rows[0].result;
const tooEarly=await harvest(now);assert.equal(tooEarly.harvested.length,0);assert.equal(tooEarly.skipped[0].reason,'not_ready');assert.ok(tooEarly.serverNow>1e12);assert.equal(tooEarly.actor.harvestInventory.turnip,8);
await db.exec('reset role');let mature=await get(host);mature.plots[0].plantedAt=now-3600000;mature.plots[0].wateredAt=now-3600000;await db.query('update public.farms set snapshot=$2 where owner_id=$1',[host,mature]);
await as(host);const ready=await harvest(now-3600000);assert.equal(ready.harvested.length,1);assert.equal(ready.actor.harvestInventory.turnip,10);assert.ok(ready.serverNow>=tooEarly.serverNow);
const duplicate=await harvest(now-3600000);assert.equal(duplicate.harvested.length,0);assert.equal(duplicate.actor.harvestInventory.turnip,10);
console.log('PASS: actual immature rejection vs mature success, clock on both returns, no duplicate harvest');
console.log('PASS: server time quota + host and guest batching; unique charges/seeds, ownership and authorization, 1 write per farm, no-change migration');
await db.close();
