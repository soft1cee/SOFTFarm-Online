// Deterministic embedded PostgreSQL test: only clock/random are substituted in
// the test database, never in production. All reward receipt/transaction code
// comes from the real migration.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const both='11111111-1111-4111-8111-111111111111',miss='22222222-2222-4222-8222-222222222222',hatOwned='33333333-3333-4333-8333-333333333333',wingOwned='44444444-4444-4444-8444-444444444444',legacy='55555555-5555-4555-8555-555555555555',banned='66666666-6666-4666-8666-666666666666';
await db.exec(`
create role anon;create role authenticated;
create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.farms(owner_id uuid primary key references auth.users,snapshot jsonb not null,updated_at timestamptz default now());
grant select on public.farms to authenticated;
create schema farm_activity_private;
revoke all on schema farm_activity_private from public,anon,authenticated;
create function farm_activity_private.test_clock() returns timestamptz language sql stable as $$select to_timestamp(current_setting('test.seconds')::double precision)$$;
create function farm_activity_private.test_random() returns double precision language plpgsql as $$
declare idx int:=current_setting('test.roll_index')::int;rolls jsonb:=current_setting('test.rolls')::jsonb;
begin if idx>=jsonb_array_length(rolls) then raise exception 'Unexpected extra random draw';end if;
perform set_config('test.roll_index',(idx+1)::text,false);return (rolls->>idx)::double precision;end$$;
create table public.write_audit(owner_id uuid);
create function public.log_farm_write() returns trigger language plpgsql as $$begin insert into public.write_audit values(new.owner_id);return new;end$$;
create trigger test_audit after update on public.farms for each row execute function public.log_farm_write();
create function public.save_game_farm(state jsonb,source text) returns void language plpgsql security definer set search_path='' as $$
begin
  if source in ('admin-pen','coop-harvest') then raise exception 'Invalid save source'; end if;
end$$;
grant execute on function public.save_game_farm(jsonb,text) to authenticated;
`);
const replaceDeps=s=>s.replaceAll('clock_timestamp()','farm_activity_private.test_clock()').replaceAll('random()','farm_activity_private.test_random()');
const old=await fs.readFile(new URL('../supabase/migrations/20261225003000_santa_hat_draw.sql',import.meta.url),'utf8');await db.exec(replaceDeps(old));
const base={version:1,gold:12345,level:4,exp:6,seedInventory:{'turnip-lv1':4},harvestInventory:{turnip:22,'wing02':1},animalZonesUnlocked:{chicken:true,pig:false,cow:false},animalPenPurchasedAt:{chicken:'old'},bulkPurchaseRevision:7,harvestRevision:8,adminRevision:10,resetToken:'r1',plots:[]};
for(const id of [both,miss,hatOwned,wingOwned,legacy,banned]){await db.query('insert into auth.users values($1,null)',[id]);const stock={...base.harvestInventory};if(id===hatOwned)stock['santa-hat']=1;if(id===wingOwned)stock.wing01=1;await db.query('insert into farms(owner_id,snapshot) values($1,$2::jsonb)',[id,JSON.stringify({...base,harvestInventory:stock})]);}
await db.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[banned]);
const all=async()=>(await db.query('select owner_id,snapshot,updated_at from farms order by owner_id')).rows;
const before=await all();
const migration=await fs.readFile(new URL('../supabase/migrations/20261226174000_santa_wing01_reward.sql',import.meta.url),'utf8');
assert.ok(migration.includes('random()<0.25')&&migration.includes('random()<0.10'));
await db.exec(replaceDeps(migration));assert.deepEqual(await all(),before);
const round=1000000;let time=round*1800+100;
const context=async(id,rolls=[],role='authenticated',seconds=time)=>{
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('test.seconds',$2,false),set_config('test.rolls',$3,false),set_config('test.roll_index','0',false)",[id,String(seconds),JSON.stringify(rolls)]);
  await db.exec('set role '+role);
};
const draw=async(r=round,rev=10)=>(await db.query('select public.farm_santa_rewards_draw($1,$2) r',[r,rev])).rows[0].r;
const get=async(id)=>(await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot;
const check=msg=>console.log('PASS:',msg);
check('migration does not rewrite existing player rows, exact 25% hat and 10% wing thresholds');
await context(both,[.249999,.099999]);const won=await draw();assert.deepEqual(won.awards,['santa-hat','wing01']);assert.equal(won.hat,'won');assert.equal(won.wing01,'won');assert.equal(won.state.adminRevision,11);
assert.deepEqual(won.state.harvestInventory,{...base.harvestInventory,'santa-hat':1,wing01:1});
for(const k of ['gold','level','exp','seedInventory','animalZonesUnlocked','animalPenPurchasedAt','bulkPurchaseRevision','harvestRevision','resetToken'])assert.deepEqual(won.state[k],base[k],k);
await context(both,[]);const retry=await draw();assert.deepEqual(retry.awards,[]);assert.deepEqual(retry.state,won.state);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from write_audit')).rows[0].n,1);
check('both independent rolls can win in one farm update, repeat reconciles without more draws or items');
await context(miss,[.25,.10]);const missed=await draw();assert.equal(missed.hat,'missed');assert.equal(missed.wing01,'missed');assert.deepEqual(missed.awards,[]);
await context(miss,[]);const repeated=await draw();assert.equal(repeated.hat,'already_drawn');assert.equal(repeated.wing01,'already_drawn');
assert.equal((await get(miss)).adminRevision,10);
await context(miss,[.1,.01],'authenticated',time+1800);assert.deepEqual((await draw(round+1)).awards,['santa-hat','wing01']);
check('exact threshold misses; retry cannot reroll; eligible again next winter round');
await context(hatOwned,[.09]);const wing=await draw();assert.equal(wing.hat,'owned');assert.deepEqual(wing.awards,['wing01']);
await context(wingOwned,[.2]);const hat=await draw();assert.equal(hat.wing01,'owned');assert.deepEqual(hat.awards,['santa-hat']);
check('players who own one reward remain eligible for the other without duplicates');
await context(legacy,[.9]);const oldDraw=(await db.query('select public.farm_santa_hat_draw($1) r',[round])).rows[0].r;assert.equal(oldDraw.status,'missed');
await context(legacy,[.09]);const nowDraw=await draw();assert.equal(nowDraw.hat,'already_drawn');assert.deepEqual(nowDraw.awards,['wing01']);
check('old-client Santa hat receipt blocks second hat roll while new Wing01 draw is still eligible');
await context(miss,[],'authenticated',round*1800+300);assert.equal((await draw()).status,'inactive');
await context(miss,[]);assert.equal((await draw(round+1)).status,'inactive');
await context(banned,[]);await assert.rejects(draw(),/Sign in required/);
await context('aaa','[]','anon');await assert.rejects(draw(),/permission denied/);
await context(both,[]);await assert.rejects(db.query("select public.save_game_farm('{}','santa-reward')"),/Invalid save source/);
check('outside winter, wrong round, banned/anon, source spoof rejected');
await db.close();
