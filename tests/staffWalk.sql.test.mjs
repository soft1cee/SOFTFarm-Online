// Run with PGLITE_MODULE pointing at an installed @electric-sql/pglite ESM entry.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const staff='11111111-1111-4111-8111-111111111111', player='22222222-2222-4222-8222-222222222222',
  guest='33333333-3333-4333-8333-333333333333', offline='44444444-4444-4444-8444-444444444444', banned='55555555-5555-4555-8555-555555555555';
await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.profiles(id uuid primary key references auth.users,username text not null,is_admin boolean default false);
create table public.farms(owner_id uuid primary key references auth.users,snapshot jsonb not null);
create table public.farm_staff(player_id uuid primary key references auth.users);
create table public.farm_presence(player_id uuid primary key references auth.users,x numeric not null,y numeric not null,map_owner uuid not null,seen_at timestamptz not null);
create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);
create table public.farm_characters(owner_id uuid primary key,selected text);
create table public.friend_requests(sender_id uuid,recipient_id uuid);
create schema farm_activity_private;
revoke all on schema farm_activity_private from public,anon,authenticated;
create table farm_activity_private.sessions(user_id uuid,expires_at timestamptz);
create function public.farm_is_staff() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.farm_staff where player_id=auth.uid())$$;
`);
const old=await fs.readFile(new URL('../supabase/migrations/20261225002300_staff_and_fishing.sql',import.meta.url),'utf8');
await db.exec(old.slice(old.indexOf('create function public.farm_publish_presence('),old.indexOf('create function public.farm_observe(')));
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261226160700_staff_walk_visits.sql',import.meta.url),'utf8'));
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261228010000_staff_walk_appearance.sql',import.meta.url),'utf8'));
const adminSql=await fs.readFile(new URL('../supabase/migrations/20261224000300_admin_and_crop_thieves.sql',import.meta.url),'utf8');
await db.exec(adminSql.slice(adminSql.indexOf('create or replace function public.require_farm_admin()'),adminSql.indexOf('create or replace function public.admin_farm_dashboard(')));
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261225002600_staff_target_lookup.sql',import.meta.url),'utf8'));
await db.exec('revoke all on function public.farm_observe(uuid) from public,anon; grant execute on function public.farm_observe(uuid) to authenticated;');
for(const [id,name] of [[staff,'staff'],[player,'farmer'],[guest,'guest'],[offline,'offline'],[banned,'banned']]){
  await db.query('insert into auth.users(id) values($1)',[id]);
  await db.query('insert into profiles(id,username) values($1,$2)',[id,name]);
  await db.query("insert into farms values($1, jsonb_build_object('gold',777,'seedInventory',jsonb_build_object('secret',1),'plots','[]'::jsonb,'houseLevel',2))",[id]);
}
await db.query('insert into farm_staff values($1)',[staff]);
for(const id of [player,guest,banned])await db.query("insert into farm_activity_private.sessions values($1,now()+interval '90 seconds')",[id]);
await db.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[banned]);
await db.query("insert into coop_members values($1,$2,now())",[player,guest]);
const as=async(id,role='authenticated')=>{await db.exec('reset role;');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role);};
const get=async(sql,args=[]) => (await db.query(sql,args)).rows[0].result;
const heartbeat=async(id,room=null)=>{await as(id);return get('select public.farm_publish_presence_with_staff(800,300,$1) result',[room]);};
const walk=async(target,map=null,hidden=false,rev=null)=>get('select public.farm_staff_walk($1,$2,820,300,$3,$4) result',[target,map,hidden,rev]);
await heartbeat(player); await heartbeat(guest,player); await as(staff);
const inspected=await get('select public.farm_observe($1) result',[player]);
assert.equal(inspected.length,1);assert.equal(inspected[0].gold,777);
assert.equal(inspected[0].seeds.secret,1);
await as(guest);await assert.rejects(get('select public.farm_observe($1) result',[player]),/Admin required/);
await as('', 'anon');await assert.rejects(get('select public.farm_observe($1) result',[player]),/permission denied/);
await as(staff);
const rows=await get('select public.farm_staff_roster() result');
assert.equal(rows.length,4);assert.equal(rows.find(x=>x.id===offline).online,false);assert.equal(rows.find(x=>x.id===banned).online,false);
assert.equal(rows.find(x=>x.id===player).warpable,true);assert.equal(rows.find(x=>x.id===guest).warpable,true);
let result=await walk(player);
assert.equal(result.map,player);assert.equal(result.peers.length,2);assert.deepEqual(Object.keys(result.state).sort(),['houseLevel','plots']);
assert.deepEqual(await heartbeat(player),[]);await as(staff);
result=await walk(guest,player,false,result.revision);assert.equal(result.state,null);
assert.equal((await heartbeat(player))[0].id,staff);assert.equal((await heartbeat(guest,player))[0].id,staff);
// All premium models and effect IDs are read from existing server-owned state,
// not accepted as visitor movement RPC arguments. Only appearance is exposed.
const appearances=[
  ['owner-moonfox','firefly-aura'],['owner-mushroom','sakura-wings'],
  ['owner-starlight','star-halo'],['owner-catroyal','wing02'],['gardener-man','wing01']
];
for(const [outfit,wing] of appearances){
  await db.exec('reset role');
  await db.query('insert into farm_characters(owner_id,selected) values($1,$2) on conflict(owner_id) do update set selected=excluded.selected',[staff,outfit]);
  await db.query("update farms set snapshot=snapshot||jsonb_build_object('equippedWing',$2::text,'santaHatEquipped',true,'harvestInventory',jsonb_build_object($2::text,1,'santa-hat',1,'secret',999)) where owner_id=$1",[staff,wing]);
  const seen=(await heartbeat(player))[0];assert.equal(seen.id,staff);assert.equal(seen.outfit,outfit);assert.equal(seen.wing,wing);assert.equal(seen.hat,true);
  assert.deepEqual(Object.keys(seen).sort(),['hat','id','name','outfit','wing','x','y']);
  assert.equal((await heartbeat(guest,player))[0].wing,wing);
}
await db.exec('reset role');
await db.query("update farms set snapshot=snapshot||jsonb_build_object('equippedWing','star-halo','santaHatEquipped',true,'harvestInventory',jsonb_build_object('star-halo',0,'santa-hat','bad','secret',999)) where owner_id=$1",[staff]);
assert.equal((await heartbeat(player))[0].wing,null);assert.equal((await heartbeat(player))[0].hat,false);
await db.exec('reset role');
await db.query("update farms set snapshot=(snapshot-'equippedWing')||jsonb_build_object('wingEquipped',true,'harvestInventory',jsonb_build_object('wing01',1)) where owner_id=$1",[staff]);
assert.equal((await heartbeat(player))[0].wing,'wing01','legacy saved equipped wing respected');
await db.exec('reset role');
await db.query("insert into farm_characters values($1,'owner-catroyal')",[player]);
await db.query("update farms set snapshot=snapshot||jsonb_build_object('equippedWing','sakura-wings','harvestInventory',jsonb_build_object('sakura-wings',1)) where owner_id=$1",[player]);
await as(staff);const seenPeer=(await walk(player,player,false)).peers.find(x=>x.id===player);
assert.equal(seenPeer.outfit,'owner-catroyal');assert.equal(seenPeer.wing,'sakura-wings');
assert.deepEqual(Object.keys(seenPeer).sort(),['hat','id','name','outfit','wing','x','y']);
console.log('PASS SQL: all premium skins/effects, legacy Wing01, no fake unowned effects, projected visitor and player only');

await as(staff);await walk(guest,player,true);assert.deepEqual(await heartbeat(player),[]);
await as(staff);await assert.rejects(walk(offline),/offline/);await assert.rejects(walk(banned),/offline/);
await assert.rejects(walk(guest,offline),/changed map/);
await walk(player,player,false);await as(guest);await assert.rejects(get('select public.farm_staff_roster() result'),/Staff only/);
await assert.rejects(walk(player),/Staff only/);
await assert.rejects(db.query('select * from farm_activity_private.staff_walkers'),/permission denied/);
assert.deepEqual(await heartbeat(guest,offline),[],'forged room does not see staff');await heartbeat(guest,player);
await as('', 'anon');await assert.rejects(get('select public.farm_staff_roster() result'),/permission denied/);
await db.exec('reset role');await db.query("update farm_activity_private.staff_walkers set expires_at=now()-interval '1 second'");
assert.deepEqual(await heartbeat(player),[]);
await as(staff);await walk(player,player,false);await get('select public.farm_staff_walk_leave() result');
assert.deepEqual(await heartbeat(player),[]);
await as(staff);await walk(player,player,false);await db.exec('reset role');await db.query('delete from farm_staff where player_id=$1',[staff]);await as(staff);
await assert.rejects(walk(player),/Staff only/);await assert.rejects(get('select public.farm_observe($1) result',[player]),/Admin required/);assert.deepEqual(await heartbeat(player),[]);
await db.exec('reset role');
assert.equal((await db.query('select count(*)::int n from public.friend_requests')).rows[0].n,0);
assert.equal((await db.query("select count(*)::int n from farms where snapshot->>'gold'='777'")).rows[0].n,5);
assert.equal((await db.query('select count(*)::int n from public.coop_members')).rows[0].n,1);
console.log('PASS SQL: roster, offline/banned, solo & co-op, hidden/visible, no data leakage, ordinary/anon denied, forged room, expiry, leave, revocation, unchanged farms/friends/members');
await db.close();
