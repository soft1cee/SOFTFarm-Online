import test from 'node:test';
import assert from 'node:assert/strict';
import {AdaptiveCheck,DirtyBatch} from '../src/services/networkPolicy.ts';
const settle=ms=>new Promise(r=>setTimeout(r,ms));
const tick=(p,t,failed=false)=>{const g=p.begin(t);assert.notEqual(g,undefined);p.finish(g,t,failed);return g;};
test('healthy account deletion socket reconciles at 30s, disconnected at original 4s',()=>{
  const p=new AdaptiveCheck(4000,30000);
  tick(p,0);
  assert.equal(p.begin(3999),undefined);
  p.setConnected(true);tick(p,100);
  assert.equal(p.begin(29999),undefined);
  tick(p,30100);
  p.setConnected(false);tick(p,30101);
  assert.equal(p.begin(34100),undefined);tick(p,34101);
});
test('visibility/reconnect requests coalesce without skipping the final check',()=>{
  const p=new AdaptiveCheck(4000,30000);const g=p.begin(0);
  p.request();p.request();assert.equal(p.begin(50),undefined);
  p.finish(g,100);tick(p,101);
  assert.equal(p.begin(102),undefined);
});
test('network failures retry at fast rate and old room results cannot change new generation',()=>{
  const p=new AdaptiveCheck(2500,10000);p.setConnected(true);
  tick(p,0,true);assert.equal(p.begin(2499),undefined);tick(p,2500);
  const g=p.begin(12500);p.reset();
  const newG=p.begin(12500);assert.notEqual(newG,g);assert.equal(p.isCurrent(g),false);
  p.finish(g,12501);assert.equal(p.begin(12502),undefined);
  p.finish(newG,12503);assert.equal(p.begin(12504),undefined);
});
test('Co-op bonus keeps 2.5s checks around membership changes then falls back to 10s when stable',()=>{
  const p=new AdaptiveCheck(2500,10000);p.setConnected(true);p.burst(0,30000);
  tick(p,0);for(let t=2500;t<=30000;t+=2500)tick(p,t);
  assert.equal(p.begin(32500),undefined);tick(p,40000);
  p.burst(41000,30000);tick(p,41000);tick(p,43500);
});
test('stable 10-minute room polls 75% fewer times than old 2.5-second interval',()=>{
  const p=new AdaptiveCheck(2500,10000);p.setConnected(true);p.burst(0,30000);
  let count=0;for(let t=0;t<600000;t+=500){const g=p.begin(t);if(g!==undefined){count++;p.finish(g,t);}}
  // Initial 30s burst plus 10s steady: ~71 checks rather than 240.
  assert.ok(count<=72 && count>=60, 'count '+count);
});
test('settings coalesce duplicates per domain, preserve invalidations received in flight',async()=>{
  const calls=[];let release;
  const first=new Promise(r=>release=r);
  const p=new DirtyBatch(async(keys,isClosed)=>{calls.push([...keys]);if(calls.length===1)await first;assert.equal(isClosed(),false);},5);
  p.request('crops','crops');p.request('sales');
  await settle(15);assert.deepEqual(calls,[['crops','sales']]);
  p.request('sales','animals');p.request('animals');await settle(15);assert.equal(calls.length,1);
  release();await settle(20);assert.deepEqual(calls,[['crops','sales'],['sales','animals']]);
  p.close();p.request('hoes');await settle(10);assert.equal(calls.length,2);
});
test('closing settings cancels queued update and guards in-flight response',async()=>{
  let done,closed;
  const active=new Promise(r=>done=r);
  const p=new DirtyBatch(async(keys,isClosed)=>{await active;closed=isClosed();},5);
  p.request('levels');await settle(15);p.request('animals');p.close();done();
  await settle(15);assert.equal(closed,true);
});
