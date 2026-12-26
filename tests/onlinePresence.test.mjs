import test from 'node:test';
import assert from 'node:assert/strict';
import { startOnlinePresence,stopOnlinePresence } from '../src/services/onlinePresence.ts';
globalThis.window=new EventTarget();
globalThis.document=new EventTarget();
Object.assign(document,{hidden:false});
window.setInterval=setInterval;window.clearInterval=clearInterval;
const settle=()=>new Promise(r=>setImmediate(r));
function fakeClient(){
  const calls=[];
  return {calls,rpc(name,args){calls.push([name,args]);return {abortSignal:()=>Promise.resolve({error:null})};}};
}
test('one session per loaded tab and repeated sign-in event does not send a duplicate',async()=>{
  const client=fakeClient();
  try{
    startOnlinePresence(client,'user');startOnlinePresence(client,'user');await settle();
    assert.equal(client.calls.length,1);assert.equal(client.calls[0][0],'farm_online_touch');
    const session=client.calls[0][1].p_session;
    await stopOnlinePresence(true);
    assert.deepEqual(client.calls[1],['farm_online_leave',{p_session:session}]);
    window.dispatchEvent(new Event('online'));await settle();
    assert.equal(client.calls.length,2);
  }finally{await stopOnlinePresence(false);}
});
test('auth loss stops the lease without trying an unauthorized logout RPC',async()=>{
  const client=fakeClient();startOnlinePresence(client,'a');await settle();
  await stopOnlinePresence(false);
  window.dispatchEvent(new Event('online'));await settle();
  assert.equal(client.calls.length,1);
});
