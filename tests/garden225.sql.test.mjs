/* PGlite: provide schema-only live DDL read before migration. No live player data.
 * GARDEN_RPC_DDL: coop_act, coop_request, coop_water_batch, coop_harvest_batch
 * GARDEN_SAVE_DDL: save_game_farm and farm_activity_private.validate_plot_save
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
const db=new PGlite();
const owner='11111111-1111-4111-8111-111111111111',guest='22222222-2222-4222-8222-222222222222',stranger='33333333-3333-4333-8333-333333333333';
const read=async(name)=>fs.readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
await db.exec(`
create role anon;create role authenticated;create role service_role;
create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,banned_until timestamptz);
create table public.farms(owner_id uuid primary key,snapshot jsonb not null,updated_at timestamptz default now());
create table public.coop_rooms(owner_id uuid primary key,allowed_tools text[],opened_at timestamptz default now());
create table public.coop_members(owner_id uuid,member_id uuid,seen_at timestamptz);
create table public.coop_commands(owner_id uuid,sender_id uuid,tool text,col int,row int,seed_id text);
create table public.friend_requests(sender_id uuid,recipient_id uuid,status text);
create table public.crop_level_settings(crop_id text,level int,growth_minutes numeric,yield_multiplier numeric,primary key(crop_id,level));
create schema farm_activity_private;
create function public.coop_growth_percent(uuid) returns numeric language sql as $$select 20::numeric$$;
create function public.farm_growth_clock(ms numeric) returns numeric language sql immutable as $$select ms$$;
create function farm_activity_private.pen_flags(value jsonb) returns jsonb language sql immutable as $$select jsonb_build_object('chicken',false,'pig',false,'cow',false)$$;
grant select on public.farms to authenticated;
`);
const quota=await read('20261226173000_global_plot_quota.sql');
await db.exec(quota.slice(0,quota.indexOf('-- Local/solo actions')));
await db.exec(await fs.readFile(process.env.GARDEN_RPC_DDL,'utf8'));
await db.exec(await fs.readFile(process.env.GARDEN_SAVE_DDL,'utf8'));
const revision=await read('20261227151400_plot_revision.sql');
await db.exec(revision.slice(0,revision.indexOf('-- RETURNING')));
const signatures=['public.coop_act(uuid,text,integer,integer,text,text)','public.coop_request(uuid,text,integer,integer,text)','public.coop_water_batch(uuid,jsonb,text)','public.coop_harvest_batch(uuid,jsonb,text)','farm_activity_private.validate_plot_save(uuid,jsonb,jsonb)'];
for(const sig of [...signatures,'public.save_game_farm(jsonb,text)']){
 await db.exec('revoke all on function '+sig+' from public,anon,authenticated;');
 if(sig.startsWith('public.'))await db.exec('grant execute on function '+sig+' to authenticated,service_role;');
}
const base={version:1,resetToken:'r1',gold:500,adminRevision:0,houseLevel:1,seedInventory:{'turnip-lv1':30},harvestInventory:{turnip:0,egg:4},hoeInventory:['stone'],hoeId:'stone',hoeCharges:{stone:25},plots:[]};
const sample={col:4,row:10,tilled:true,tilledBy:owner,plantedBy:owner,plantedAt:1670000000100,wateredAt:1670000000200,cropId:'turnip',cropLevel:1,growthRate:1.5};
for(const id of [owner,guest,stranger]){
 await db.query('insert into auth.users values($1,null)',[id]);
 await db.query('insert into farms(owner_id,snapshot) values($1,$2::jsonb)',[id,JSON.stringify({...base,plots:id===owner?[sample]:[]})]);
}
await db.query("insert into coop_rooms(owner_id,allowed_tools) values($1,array['hoe','seed','water','harvest'])",[owner]);
await db.query('insert into coop_members values($1,$2,now())',[owner,guest]);
await db.query("insert into friend_requests values($1,$2,'accepted')",[owner,guest]);
await db.exec("insert into crop_level_settings values('turnip',1,0,2)");
const all=async()=>(await db.query('select * from farms order by owner_id')).rows;
const get=async(id)=>(await db.query('select snapshot from farms where owner_id=$1',[id])).rows[0].snapshot;
const defs=async()=>(await Promise.all(signatures.map(async sig=>(await db.query('select pg_get_functiondef($1::regprocedure) def,proacl::text acl,proconfig,prosecdef,proowner from pg_proc where oid=$1::regprocedure',[sig])).rows[0])));
const before=await all(),beforeDefs=await defs();
const ddl=await read('20261228020000_garden_225_tiles.sql');
// A drifted guard must abort the entire migration, not partially patch RPCs.
await db.exec('begin');
await db.exec(beforeDefs[1].def.replace('tile_row<>15))','tile_row <> 15))'));
await assert.rejects(db.exec(ddl),/Missing or ambiguous existing crop guard/);
await db.exec('rollback');
assert.deepEqual(await defs(),beforeDefs);
await db.exec(ddl);
const updated=await defs();
await db.exec(ddl);
assert.deepEqual(await defs(),updated,'idempotent replay');
assert.deepEqual(await all(),before,'migration changes no player row or timestamps');
for(let i=0;i<signatures.length;i++){
 const {def:oldDef,...a}=beforeDefs[i],{def:newDef,...b}=updated[i];assert.notEqual(oldDef,newDef);assert.deepEqual(a,b);
 if(i===4)continue;
 const pattern=i<2?/or not \(\((tile_col between 4 and 16[\s\S]*?)\)\)\s+or action/:/planted<=0 or not \(\((col between 4 and 16[\s\S]*?)\)\)\s+then/;
 function expr(def){const m=def.match(pattern);assert(m,signatures[i]);return '(('+m[1]+'))'}
 const c=i<2?'tile_col':'col',r=i<2?'tile_row':'row_no';
 const q='select '+c+' c,'+r+' r,'+expr(oldDef)+' old_ok,'+expr(newDef)+' new_ok from generate_series(-12,24) '+c+' cross join generate_series(5,25) '+r;
 const rows=(await db.query(q)).rows;
 let oldCount=0,newCount=0;for(const x of rows){const add=x.c>=17&&x.c<=19&&x.r>=10&&x.r<=12;assert.equal(x.new_ok,x.old_ok||add);oldCount+=Number(x.old_ok);newCount+=Number(x.new_ok)}
 assert.equal(oldCount,216);assert.equal(newCount,225);
}
console.log('PASS all four exact SQL guard predicates accept exactly 225; same ACL/security/owner/config; no player rows changed');
const as=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role)};
const act=async(target,tool,c,r)=>(await db.query("select public.coop_act($1,$2,$3,$4,'turnip-lv1','stone') v",[target,tool,c,r])).rows[0].v;
const batch=async(name,target,item)=>(await db.query('select public.'+name+'($1,$2::jsonb,$3) r',[target,JSON.stringify([item]),'r1'])).rows[0].r;
const request=async(c,r)=>db.query("select public.coop_request($1,'hoe',$2,$3,null)",[owner,c,r]);
const save=async(state)=>db.query("select public.save_game_farm($1::jsonb,'session')",[JSON.stringify(state)]);
const reject=async(fn,reason)=>{const prior=await all();await assert.rejects(fn,reason);assert.deepEqual(await all(),prior)};
await as(guest);
for(let c=17;c<=19;c++)for(let r=10;r<=12;r++){
 await request(c,r);
 await act(owner,'hoe',c,r);
 let v=await act(owner,'seed',c,r);
 const plot=v.plots.find(p=>p.col===c&&p.row===r),item={col:c,row:r,plantedAt:plot.plantedAt};
 await batch('coop_water_batch',owner,item);
 let beforeCount=(await get(guest)).harvestInventory.turnip;
 await batch('coop_harvest_batch',owner,item);
 assert.equal((await get(guest)).harvestInventory.turnip,beforeCount+2);
 await batch('coop_harvest_batch',owner,item);
 assert.equal((await get(guest)).harvestInventory.turnip,beforeCount+2);
}
for(const [c,r] of [[17,13],[19,9],[20,10],[16,13],[10,10],[-5,9]]){
 await reject(()=>act(owner,'hoe',c,r),/Invalid action/);
 await assert.rejects(request(c,r),/Invalid action/);
 await reject(()=>batch('coop_water_batch',owner,{col:c,row:r,plantedAt:1}),/Invalid water tile/);
 await reject(()=>batch('coop_harvest_batch',owner,{col:c,row:r,plantedAt:1}),/Invalid harvest tile/);
}
await as(stranger);await reject(()=>act(owner,'hoe',17,10),/Action not allowed/);
await as(owner,'anon');await assert.rejects(act(owner,'hoe',17,10),/permission denied/);
console.log('PASS every new tile actual friend request + till/seed/water/harvest with exact duplicate-safe yield; invalid neighbors and unauthorized denied');
await db.exec('reset role');
await db.query('delete from coop_rooms where owner_id=$1',[owner]);
await as(owner);
let closed=await get(owner);
await save({...closed,gold:501}); // legacy client with only legacy plots still safe
closed=await get(owner);
const newCrop={...sample,col:17,row:10};
await save({...closed,plotLayoutVersion:2,plots:[...closed.plots,newCrop]});
const withNew=await get(owner);
// Old client can still preserve all existing new records exactly during metadata saves.
const exactOld={...withNew,gold:502};delete exactOld.plotLayoutVersion;
await save(exactOld);
const unchanged=await get(owner);assert.deepEqual(unchanged.plots,withNew.plots);
const oldExtra={...unchanged,plots:[...unchanged.plots,newCrop]};delete oldExtra.plotLayoutVersion;
await reject(()=>save(oldExtra),/Farm layout updated/);
const oldDrop={...unchanged,plots:unchanged.plots.filter(p=>p.col!==17)};delete oldDrop.plotLayoutVersion;
await reject(()=>save(oldDrop),/Farm layout updated/);
const oldRewrite={...unchanged,plots:unchanged.plots.map(p=>p.col===17?{...p,wateredAt:null}:p)};delete oldRewrite.plotLayoutVersion;
await reject(()=>save(oldRewrite),/Farm layout updated/);
await save({...unchanged,plotLayoutVersion:2,plots:unchanged.plots.filter(p=>p.col!==17)});
assert.equal((await get(owner)).plots.some(p=>p.col===17),false);
assert.deepEqual((await get(owner)).plots.find(p=>p.col===4),sample);
console.log('PASS closed solo legacy saves without new IDs; reject omitted/rewritten new records; marker-2 legitimate harvest removal preserves legacy crop');
await db.close();
