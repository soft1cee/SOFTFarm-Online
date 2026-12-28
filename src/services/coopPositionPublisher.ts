import type { FashionEffectId,EquippedFashion } from '../simulation/fashionEffects';
// Position broadcasts are lossy snapshots, not authoritative farm actions.
export type CoopPosition = {id:string;hidden:true} | {
  id:string;name:string;wing:FashionEffectId|null;hat:boolean;fashion?:Readonly<EquippedFashion>;fishing:boolean;outfit:string;x:number;y:number
};

const POSITION_INTERVAL_MS=120;
const IDLE_REFRESH_MS=60_000;

export class CoopPositionPublisher {
  private peerCount=0;
  private lastCheck=-Infinity;
  private lastSent=-Infinity;
  private lastPayload:string|undefined;

  reset():void {
    this.peerCount=0;
    this.invalidate();
  }

  // A new/returning peer needs the full current snapshot, even while we stand still.
  invalidate():void {
    this.lastCheck=-Infinity;
    this.lastSent=-Infinity;
    this.lastPayload=undefined;
  }

  setPeerCount(count:number):void {
    if(count>this.peerCount||count===0&&this.peerCount!==0)this.invalidate();
    this.peerCount=count;
  }

  take(now:number,position:()=>CoopPosition):CoopPosition|undefined {
    if(this.peerCount===0||now-this.lastCheck<POSITION_INTERVAL_MS)return;
    this.lastCheck=now;
    const payload=position();
    const key=JSON.stringify(payload);
    // Sparse refresh repairs a lost final packet without a continuous idle stream.
    if(key===this.lastPayload&&now-this.lastSent<IDLE_REFRESH_MS)return;
    this.lastPayload=key;
    this.lastSent=now;
    return payload;
  }
}
