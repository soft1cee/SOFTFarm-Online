/** A conservative estimate from the database's own clock.  Start at receipt:
 * network travel time can only make the estimate slightly behind the server.
 * Monotonic elapsed time avoids a device clock adjustment reviving the bug.
 */
export class ServerGrowthClock {
  private sample?: {server:number; received:number};
  observe(server:unknown,received=performance.now()):void{
    if(typeof server!=='number'||!Number.isSafeInteger(server)||server<1_000_000_000_000||!Number.isFinite(received))return;
    if(this.sample&&server<this.sample.server)return; // out-of-order response
    this.sample={server,received};
  }
  now(deviceNow=Date.now(),monotonicNow=performance.now()):number{
    if(!this.sample)return deviceNow-5000; // old server or temporary initial load
    return this.sample.server+Math.max(0,monotonicNow-this.sample.received);
  }
}
