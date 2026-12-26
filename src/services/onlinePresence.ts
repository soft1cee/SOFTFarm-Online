import type { SupabaseClient } from '@supabase/supabase-js';

const HEARTBEAT_MS=30_000;
const RESUME_MS=10_000;
type Lease={
  userId:string;sessionId:string;client:SupabaseClient;timer:number;listeners:AbortController;
  pending:Promise<void>|undefined;lastTouch:number;stopped:boolean;lastError:string;
};
let active:Lease|undefined;

function touch(lease:Lease,force=false):void{
  if(lease.stopped||lease.pending||(!force&&Date.now()-lease.lastTouch<RESUME_MS))return;
  lease.pending=(async()=>{
    try{
      const {error}=await lease.client.rpc('farm_online_touch',{p_session:lease.sessionId}).abortSignal(AbortSignal.timeout(5000));
      if(error)throw error;
      lease.lastTouch=Date.now();lease.lastError='';
    }catch(e){
      const message=String((e as {message?:string}).message??e);
      if(message!==lease.lastError){console.warn('Online presence unavailable:',message);lease.lastError=message;}
    }
  })().finally(()=>{lease.pending=undefined;});
}

// One lease per loaded tab, deduplicated by the server at account level.
export function startOnlinePresence(client:SupabaseClient,userId:string):void{
  if(active?.userId===userId)return;
  void stopOnlinePresence(false);
  const lease:Lease={userId,sessionId:crypto.randomUUID(),client,timer:0,listeners:new AbortController(),pending:undefined,lastTouch:0,stopped:false,lastError:''};
  active=lease;
  const options={signal:lease.listeners.signal};
  lease.timer=window.setInterval(()=>touch(lease),HEARTBEAT_MS);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)touch(lease);},options);
  window.addEventListener('online',()=>touch(lease,true),options);
  window.addEventListener('pageshow',()=>touch(lease),options);
  touch(lease,true);
}

// Use before explicit sign-out. Closing/crashing a tab expires its lease on the server.
export async function stopOnlinePresence(reportLeave:boolean):Promise<string|undefined>{
  const lease=active;
  if(!lease)return;
  active=undefined;lease.stopped=true;
  window.clearInterval(lease.timer);lease.listeners.abort();
  if(reportLeave){
    try{
      await lease.pending;
      const {error}=await lease.client.rpc('farm_online_leave',{p_session:lease.sessionId}).abortSignal(AbortSignal.timeout(5000));
      if(error)throw error;
    }catch(e){console.warn('Online leave could not be reported:',e);}
  }
  return lease.userId;
}
