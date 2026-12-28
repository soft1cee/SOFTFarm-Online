/** Canvas-only touch recognizer. No game state, RPCs, or document-wide
 * touch-action suppression. Pointer capture keeps releases reliable on iOS. */
export type TouchPoint={x:number;y:number};
type Mode='idle'|'pending'|'drag'|'pinch'|'consumed';
interface Options{
  enabled:()=>boolean;
  axes:(axes:TouchPoint)=>void;
  tap:(point:TouchPoint)=>void;
  pinchStart:(mid:TouchPoint)=>void;
  pinch:(mid:TouchPoint,scale:number)=>void;
  longPressTarget?:(point:TouchPoint)=>string|null;
  longPress?:(id:string)=>void;
}
const DEADZONE=10,MAX_TAP_MS=500,LONG_PRESS_MS=550;
const zero=()=>({x:0,y:0});
const distance=(a:TouchPoint,b:TouchPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
const midpoint=(a:TouchPoint,b:TouchPoint)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
export class CanvasTouchGestures{
  private controller=new AbortController();
  private points=new Map<number,TouchPoint>();
  private mode:Mode='idle';
  private origin:TouchPoint=zero();
  private startTime=0;
  private startSpan=1;
  private hold?:number;
  private touchAt=-Infinity;
  private previousTouchAction:string;
  private previousSelect:string;
  private previousCallout:string;
  constructor(private canvas:HTMLCanvasElement,private options:Options){
    this.previousTouchAction=canvas.style.touchAction;
    this.previousSelect=canvas.style.userSelect;
    this.previousCallout=canvas.style.getPropertyValue('-webkit-touch-callout');
    canvas.style.touchAction='none';canvas.style.userSelect='none';canvas.style.setProperty('-webkit-touch-callout','none');
    const signal=this.controller.signal,listener={capture:true,passive:false,signal};
    canvas.addEventListener('pointerdown',this.down,listener);
    canvas.addEventListener('pointermove',this.move,listener);
    canvas.addEventListener('pointerup',this.up,listener);
    canvas.addEventListener('pointercancel',this.cancelPointer,listener);
    canvas.addEventListener('lostpointercapture',this.cancelPointer,listener);
    // If capture is unavailable or lost, a terminal touch anywhere still clears it.
    window.addEventListener('pointerup',e=>{if(e.pointerType==='touch'&&this.points.has(e.pointerId)&&e.target!==canvas)this.cancel();},{signal});
    window.addEventListener('pointercancel',e=>{if(this.points.has(e.pointerId))this.cancel();},{signal});
    window.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&e.target!==canvas&&this.points.size)this.cancel();},{capture:true,signal});
    window.addEventListener('blur',this.cancel,{signal});
    window.addEventListener('pagehide',this.cancel,{signal});
    window.addEventListener('resize',this.cancel,{signal});
    window.addEventListener('orientationchange',this.cancel,{signal});
    document.addEventListener('visibilitychange',this.cancel,{signal});
    canvas.addEventListener('contextmenu',e=>{if(this.isTouchContext(e))e.preventDefault();},listener);
  }
  /** Suppress only compatibility mouse events from touch; real desktop mouse stays native. */
  isTouchContext(event:MouseEvent|null|undefined):boolean{
    if(!event)return false;
    const type=(event as PointerEvent).pointerType,capabilities=(event as MouseEvent&{sourceCapabilities?:{firesTouchEvents?:boolean}}).sourceCapabilities;
    if(type==='touch'||capabilities?.firesTouchEvents===true)return true;
    if(type==='mouse'||capabilities?.firesTouchEvents===false)return false;
    return performance.now()-this.touchAt<800;
  }
  get suppressMovement():boolean{return this.mode==='pinch'||this.mode==='consumed';}
  private point=(e:PointerEvent):TouchPoint=>({x:e.clientX,y:e.clientY});
  private stopHold(){if(this.hold!==undefined){window.clearTimeout(this.hold);this.hold=undefined;}}
  private down=(event:PointerEvent)=>{
    if(event.pointerType!=='touch')return;
    this.touchAt=performance.now();event.preventDefault();
    if(!this.options.enabled()){this.cancel();return;}
    // A new primary touch cannot belong to an earlier incomplete gesture.
    if(event.isPrimary&&this.points.size)this.cancel();
    try{this.canvas.setPointerCapture(event.pointerId);}catch{/* Global release fallback still clears axes. */}
    const p=this.point(event);this.points.set(event.pointerId,p);
    if(this.points.size===1){
      this.mode='pending';this.origin=p;this.startTime=performance.now();
      const target=this.options.longPressTarget?.(p);
      if(target)this.hold=window.setTimeout(()=>{
        this.hold=undefined;if(this.mode!=='pending'||!this.options.enabled())return;
        this.mode='consumed';this.options.axes(zero());this.options.longPress?.(target);
      },LONG_PRESS_MS);
    }else{
      this.stopHold();this.options.axes(zero());
      if(this.points.size===2&&this.mode!=='consumed'){
        const [a,b]=this.points.values();this.mode='pinch';
        this.startSpan=Math.max(1,distance(a,b));this.options.pinchStart(midpoint(a,b));
      }else this.mode='consumed'; // third finger, or a completed long press
    }
  };
  private move=(event:PointerEvent)=>{
    if(event.pointerType!=='touch'||!this.points.has(event.pointerId))return;
    event.preventDefault();this.touchAt=performance.now();
    if(!this.options.enabled()||event.buttons===0){this.cancel();return;}
    const p=this.point(event);this.points.set(event.pointerId,p);
    if(this.mode==='pending'&&distance(p,this.origin)>=DEADZONE){this.mode='drag';this.stopHold();}
    if(this.mode==='drag'){
      const dx=p.x-this.origin.x,dy=p.y-this.origin.y,length=Math.hypot(dx,dy);
      this.options.axes(length>=DEADZONE?{x:dx/length,y:dy/length}:zero());
    }else if(this.mode==='pinch'){
      const [a,b]=this.points.values();
      this.options.pinch(midpoint(a,b),distance(a,b)/this.startSpan);
    }
  };
  private up=(event:PointerEvent)=>{
    if(event.pointerType!=='touch'||!this.points.has(event.pointerId))return;
    event.preventDefault();this.touchAt=performance.now();
    const p=this.point(event),tap=this.mode==='pending'&&this.points.size===1&&
      distance(p,this.origin)<DEADZONE&&performance.now()-this.startTime<=MAX_TAP_MS&&
      this.options.enabled()&&document.elementFromPoint(p.x,p.y)===this.canvas;
    this.points.delete(event.pointerId);this.stopHold();this.options.axes(zero());
    this.mode=this.points.size?'consumed':'idle'; // never turn a remaining pinch finger into a tap/drag
    if(tap)this.options.tap(p);
  };
  private cancelPointer=(e:PointerEvent)=>{if(this.points.has(e.pointerId))this.cancel();};
  cancel=()=>{
    this.stopHold();const held=[...this.points.keys()];this.points.clear();this.mode='idle';this.options.axes(zero());
    for(const id of held)try{if(this.canvas.hasPointerCapture(id))this.canvas.releasePointerCapture(id);}catch{/* Already released. */}
  };
  destroy(){
    this.cancel();this.controller.abort();this.canvas.style.touchAction=this.previousTouchAction;
    this.canvas.style.userSelect=this.previousSelect;
    if(this.previousCallout)this.canvas.style.setProperty('-webkit-touch-callout',this.previousCallout);
    else this.canvas.style.removeProperty('-webkit-touch-callout');
  }
}
