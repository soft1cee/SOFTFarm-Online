import test from 'node:test';
import assert from 'node:assert/strict';
import { CoopPositionPublisher } from '../src/services/coopPositionPublisher.ts';

const player=(extra={})=>({id:'a',name:'A',x:100,y:200,wing:null,hat:false,fishing:false,outfit:'gardener-man',...extra});
const run=(publisher,now,extra)=>publisher.take(now,()=>player(extra));

test('solo player emits zero broadcasts even while moving',()=>{
  const p=new CoopPositionPublisher();
  for(let now=0;now<60_000;now+=16)assert.equal(run(p,now,{x:now}),undefined);
});

test('two idle players each send only one initial packet and one refresh per minute',()=>{
  const a=new CoopPositionPublisher(),b=new CoopPositionPublisher();
  a.setPeerCount(1);b.setPeerCount(1);
  let count=0;
  for(let now=0;now<600_000;now+=16){
    if(run(a,now))count++;
    if(b.take(now,()=>player({id:'b'})))count++;
  }
  assert.equal(count,20);
});

test('movement remains capped at 120 ms and the final position is delivered',()=>{
  const p=new CoopPositionPublisher();p.setPeerCount(1);
  assert.equal(run(p,0).x,100);
  assert.equal(run(p,50,{x:105}),undefined);
  assert.equal(run(p,120,{x:110}).x,110);
  assert.equal(run(p,240,{x:111}).x,111);
  assert.equal(run(p,360,{x:111}),undefined);
});

test('stationary visible-state changes and hide/unhide are delivered',()=>{
  const p=new CoopPositionPublisher();p.setPeerCount(1);run(p,0);
  assert.equal(run(p,120,{fishing:true}).fishing,true);
  assert.equal(run(p,240,{outfit:'new',wing:'wing01',hat:true}).hat,true);
  assert.deepEqual(p.take(360,()=>({id:'a',hidden:true})),{id:'a',hidden:true});
  assert.equal(p.take(480,()=>({id:'a',hidden:true})),undefined);
  assert.deepEqual(run(p,600),player());
});

test('late join, room leave, reconnect and foreground invalidation force snapshots correctly',()=>{
  const p=new CoopPositionPublisher();p.setPeerCount(1);run(p,0);
  p.setPeerCount(2);assert.deepEqual(run(p,1),player());
  p.invalidate();assert.deepEqual(run(p,2),player());
  p.setPeerCount(0);assert.equal(run(p,3),undefined);
  p.setPeerCount(1);assert.deepEqual(run(p,4),player());
  p.reset();assert.equal(run(p,5),undefined);
  p.setPeerCount(1);assert.deepEqual(run(p,6),player());
});
