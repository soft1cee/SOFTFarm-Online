/** A polling fallback: keep the fast interval when Realtime is unavailable. */
export class AdaptiveCheck {
  private connected=false;
  private due=-Infinity;
  private pending=false;
  private requested=false;
  private generation=0;
  private fastUntil=-Infinity;
  private readonly fastMs:number;
  private readonly slowMs:number;
  constructor(fastMs:number,slowMs:number){this.fastMs=fastMs;this.slowMs=slowMs;}
  reset():void{this.generation++;this.connected=false;this.due=-Infinity;this.pending=false;this.requested=false;this.fastUntil=-Infinity;}
  setConnected(connected:boolean):void{
    if(this.connected===connected)return;
    this.connected=connected;
    this.request();
  }
  request():void{this.requested=true;this.due=-Infinity;}
  burst(now:number,durationMs:number):void{this.fastUntil=Math.max(this.fastUntil,now+durationMs);this.request();}
  /** Event requests are coalesced while a check is in flight; never overlap. */
  begin(now:number):number|undefined{
    if(this.pending||(!this.requested&&now<this.due))return;
    this.pending=true;this.requested=false;
    this.due=now+(this.connected&&now>=this.fastUntil?this.slowMs:this.fastMs);
    return this.generation;
  }
  finish(generation:number,now:number,failed=false):void{
    if(generation!==this.generation)return;
    this.pending=false;
    if(failed)this.due=Math.min(this.due,now+this.fastMs);
  }
  isCurrent(generation:number):boolean{return generation===this.generation;}
}

/** Coalesce overlapping settings invalidations, retaining every dirty domain. */
export class DirtyBatch<K>{
  private dirty=new Set<K>();
  private running=false;
  private closed=false;
  private timer:ReturnType<typeof setTimeout>|undefined;
  private readonly run:(keys:readonly K[],isClosed:()=>boolean)=>Promise<void>;
  private readonly delayMs:number;
  constructor(run:(keys:readonly K[],isClosed:()=>boolean)=>Promise<void>,delayMs=60){this.run=run;this.delayMs=delayMs;}
  request(...keys:K[]):void{
    if(this.closed)return;
    keys.forEach(key=>this.dirty.add(key));
    if(!this.running&&this.timer===undefined&&this.dirty.size)this.timer=setTimeout(()=>{this.timer=undefined;void this.flush();},this.delayMs);
  }
  private async flush():Promise<void>{
    if(this.closed||this.running||!this.dirty.size)return;
    this.running=true;const keys=[...this.dirty];this.dirty.clear();
    try{await this.run(keys,()=>this.closed);}
    catch(error){if(!this.closed)console.error('Settings refresh failed:',error);}
    finally{this.running=false;if(!this.closed&&this.dirty.size)this.request();}
  }
  close():void{this.closed=true;clearTimeout(this.timer);this.timer=undefined;this.dirty.clear();}
}
