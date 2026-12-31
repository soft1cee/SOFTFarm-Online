import { MAP_COLUMNS, MAP_ROWS, MAP_WIDTH, MAP_HEIGHT, TILE_SIZE, tileToWorld, worldToTile } from '../world/topDown';
import { move, type Rect, type Position } from './movement';

const MARGIN=2*TILE_SIZE+12;
export const kittenHome=tileToWorld(25,10);
const NEAR_HOME=[[21,10],[23,10],[25,10],[28,10],[30,10],[30,12],[26,12],[23,12]].map(([x,y])=>tileToWorld(x,y));
const distance=(a:Position,b:Position)=>Math.hypot(a.x-b.x,a.y-b.y);
export function kittenClear(p:Position,blockers:readonly Rect[]):boolean {
  return p.x>=MARGIN&&p.y>=MARGIN&&p.x<=MAP_WIDTH-MARGIN&&p.y<=MAP_HEIGHT-MARGIN&&
    !blockers.some(b=>p.x+8>b.x&&p.x-8<b.x+b.width&&p.y+2>b.y&&p.y-14<b.y+b.height);
}
export function kittenSegment(a:Position,b:Position,blockers:readonly Rect[]):boolean {
  const n=Math.max(1,Math.ceil(distance(a,b)/4));
  for(let i=1;i<=n;i++)if(!kittenClear({x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n},blockers))return false;
  return true;
}
export function kittenSafeSpot(p:Position,blockers:readonly Rect[]):Position|null{
  if(kittenClear(p,blockers))return {...p};
  for(const d of [12,20,30,42,56])for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    const q={x:p.x+Math.cos(angle)*d,y:p.y+Math.sin(angle)*d};
    if(kittenClear(q,blockers))return q;
  }
  return null;
}
/** Local navigation only. BFS at tile centres when the existing collision system
 * rules out a direct path. Never touches a plot, player record or network. */
export function kittenPath(a:Position,b:Position,blockers:readonly Rect[]):Position[]{
  if(kittenSegment(a,b,blockers))return [b];
  const start=worldToTile(a.x,a.y),end=worldToTile(b.x,b.y),width=MAP_COLUMNS,size=width*MAP_ROWS;
  const valid=(x:number,y:number)=>x>=0&&x<width&&y>=0&&y<MAP_ROWS;
  const nearest=(tile:Position,p:Position)=>{
    for(let r=0;r<=2;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      const x=tile.x+dx,y=tile.y+dy;if(!valid(x,y))continue;
      const q=tileToWorld(x,y);if(kittenClear(q,blockers)&&kittenSegment(p,q,blockers))return y*width+x;
    }
    return -1;
  };
  const from=nearest(start,a),to=nearest(end,b);if(from<0||to<0)return [];
  const parent=new Int32Array(size).fill(-1),queue=new Int32Array(size);
  let head=0,tail=0;queue[tail++]=from;parent[from]=from;
  while(head<tail&&parent[to]<0){
    const v=queue[head++],x=v%width,y=Math.floor(v/width),p=tileToWorld(x,y);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx=x+dx,ny=y+dy;if(!valid(nx,ny))continue;
      const next=ny*width+nx;if(parent[next]>=0)continue;
      const q=tileToWorld(nx,ny);if(!kittenSegment(p,q,blockers))continue;
      parent[next]=v;queue[tail++]=next;
    }
  }
  if(parent[to]<0)return [];
  const out:Position[]=[];let v=to;
  while(v!==from){out.push(tileToWorld(v%width,Math.floor(v/width)));v=parent[v];}
  out.push(tileToWorld(from%width,Math.floor(from/width)));out.reverse();out.push(b);
  return out;
}
export type KittenPose='idle'|'walk'|'run'|'jump'|'rub'|'lie'|'sleep';
export type KittenDirection=0|1|2|3;
export interface KittenFocus extends Position{id:string}
export interface KittenVisual extends Position{direction:KittenDirection;pose:KittenPose;frame:number;flip:boolean;lift:number}
export class KittenMotion{
  position={...kittenHome};private direction:KittenDirection=0;private pose:KittenPose='idle';
  private phaseAt=0;private nextWander=0;private nextJump=0;private destination:Position|null=null;
  private route:Position[]=[];private routeTarget:Position|null=null;private planAt=0;
  private focusId:string|null=null;private ownerLast:Position|null=null;private stillSince=0;
  private ownerHeading={x:0,y:1};private restSide:1|-1=1;private stuck=0;private lastTick=0;
  constructor(private readonly random=()=>Math.random()){}
  reset(now:number,blockers:Rect[],focus:KittenFocus|null=null){
    this.position=kittenSafeSpot(focus?{x:focus.x-24,y:focus.y+2}:kittenHome,blockers)??kittenSafeSpot(kittenHome,blockers)??{...kittenHome};
    this.focusId=focus?.id??null;this.ownerLast=focus?{x:focus.x,y:focus.y}:null;this.stillSince=now;
    this.pose='idle';this.direction=0;this.phaseAt=now;this.nextWander=now+800;this.nextJump=now+2800;
    this.destination=null;this.route=[];this.routeTarget=null;this.planAt=0;this.stuck=0;this.lastTick=now;
  }
  private change(pose:KittenPose,now:number){if(pose!==this.pose){this.pose=pose;this.phaseAt=now;}}
  private drive(target:Position,speed:number,now:number,dt:number,blockers:Rect[]):boolean{
    const actual=kittenSafeSpot(target,blockers);if(!actual)return false;
    if(distance(this.position,actual)<3)return true;
    let next=actual;
    if(!kittenSegment(this.position,actual,blockers)){
      if(now>=this.planAt||!this.routeTarget||distance(this.routeTarget,actual)>TILE_SIZE){
        this.planAt=now+650;this.route=kittenPath(this.position,actual,blockers);this.routeTarget=actual;
      }
      while(this.route.length&&distance(this.position,this.route[0]!)<5)this.route.shift();
      if(!this.route.length)return false;
      let farthest=0;for(let i=1;i<this.route.length;i++){
        if(!kittenSegment(this.position,this.route[i]!,blockers))break;farthest=i;
      }
      if(farthest)this.route.splice(0,farthest);next=this.route[0]!;
    }else{this.route=[];this.routeTarget=null;}
    const dx=next.x-this.position.x,dy=next.y-this.position.y,d=Math.hypot(dx,dy);
    const before=this.position;this.position=move(before,{x:dx,y:dy},Math.min(speed,d/Math.max(dt,.001)),dt,blockers);
    if(distance(before,this.position)>.05){
      this.direction=Math.abs(dx)>Math.abs(dy)?(dx<0?1:2):(dy<0?3:0);this.stuck=0;
    }else this.stuck+=dt*1000;
    return distance(this.position,actual)<4;
  }
  step(now:number,deltaMs:number,blockers:Rect[],focus:KittenFocus|null):KittenVisual{
    const dt=Math.min(40,Math.max(0,deltaMs))/1000;
    if(!this.lastTick)this.reset(now,blockers,focus);
    if((focus?.id??null)!==this.focusId){
      // Target changed after co-op join/leave. Preserve the kitten position
      // in a visible map, then walk back home or toward the verified owner.
      this.focusId=focus?.id??null;this.ownerLast=focus?{x:focus.x,y:focus.y}:null;this.stillSince=now;
      this.destination=null;this.route=[];this.routeTarget=null;this.change('idle',now);
    }
    this.lastTick=now;
    if(focus){
      const last=this.ownerLast??focus,delta=distance(last,focus);
      if(delta>1.0){const dx=focus.x-last.x,dy=focus.y-last.y;this.ownerHeading={x:dx/delta,y:dy/delta};this.stillSince=now;this.ownerLast={x:focus.x,y:focus.y};}
      const still=now-this.stillSince>1000,d=distance(this.position,focus);
      if(!still){
        if(d>25){
          const target={x:focus.x-this.ownerHeading.x*24,y:focus.y-this.ownerHeading.y*24};
          if(this.pose==='jump'&&now-this.phaseAt>=700)this.change('run',now);
          if(now>=this.nextJump&&d>43&&Math.abs(target.x-this.position.x)>Math.abs(target.y-this.position.y)+18&&kittenSegment(this.position,kittenSafeSpot(target,blockers)??focus,blockers)){
            this.nextJump=now+3600;
            if(this.random()<.65)this.change('jump',now);
          }
          if(this.pose!=='jump')this.change(d>44?'run':'walk',now);
          this.drive(kittenSafeSpot(target,blockers)??focus,d>60?132:102,now,dt,blockers);
        }else this.change('idle',now);
      }else{
        const sides=[this.position.x<focus.x?-1:1,this.position.x<focus.x?1:-1] as const;
        const side=sides.find(s=>kittenClear({x:focus.x+s*19,y:focus.y+3},blockers));
        if(side!==undefined){
          const foot={x:focus.x+side*19,y:focus.y+3};this.restSide=side;
          if(distance(this.position,foot)>5){
            this.change(d>52?'run':'walk',now);this.drive(foot,d>52?128:77,now,dt,blockers);
          }else{
            this.direction=side<0?2:1;
            if(!['rub','lie','sleep'].includes(this.pose))this.change('rub',now);
            else if(this.pose==='rub'&&now-this.phaseAt>=1800)this.change('lie',now);
            else if(this.pose==='lie'&&now-this.phaseAt>=1200)this.change('sleep',now);
          }
        }else if(d>25){this.change('walk',now);this.drive(focus,86,now,dt,blockers);}
        else this.change('idle',now);
      }
    }else{
      // Everyone else's farm has the kitten around the cottage only.
      if(distance(this.position,kittenHome)>250){this.change('run',now);this.drive(kittenSafeSpot(kittenHome,blockers)??kittenHome,118,now,dt,blockers);}
      else if(this.pose==='lie'){
        if(now-this.phaseAt>=1200){this.change('sleep',now);this.nextWander=now+4200;}
      }else if(this.pose==='sleep'&&now<this.nextWander){/* peaceful breathing */}
      else{
        if(!this.destination&&now>=this.nextWander){
          if(this.random()<.16){this.direction=2;this.change('lie',now);}
          else{const candidates=NEAR_HOME.filter(p=>distance(p,this.position)>36&&kittenClear(p,blockers));this.destination=candidates[Math.floor(this.random()*candidates.length)]??null;this.change(this.random()<.6?'walk':'run',now);}
        }
        if(this.destination){
          if(this.pose==='jump'&&now-this.phaseAt>700)this.change('run',now);
          if(now>=this.nextJump&&this.pose!=='jump'&&Math.abs(this.destination.x-this.position.x)>Math.abs(this.destination.y-this.position.y)+32&&this.random()<.35){
            this.change('jump',now);this.nextJump=now+3500;this.direction=this.destination.x>this.position.x?2:1;
          }
          if(this.drive(this.destination,this.pose==='walk'?46:86,now,dt,blockers)||this.stuck>1200){
            this.destination=null;this.nextWander=now+900+this.random()*1800;this.change('idle',now);this.stuck=0;this.route=[];this.routeTarget=null;
          }
        }else if(!['lie','sleep'].includes(this.pose)&&now<this.nextWander)this.change('idle',now);
        else if(this.pose==='sleep'&&now>=this.nextWander)this.change('idle',now);
      }
    }
    const age=now-this.phaseAt;let frame:number=this.direction,flip=false,lift=0;
    if(this.pose==='walk'||this.pose==='run'){frame=4+this.direction*4+Math.floor(age/(this.pose==='run'?85:145))%4;}
    else if(this.pose==='jump'){const q=Math.max(0,Math.min(1,age/700));frame=20+Math.min(3,Math.floor(q*4));flip=this.direction===1;lift=12*Math.sin(Math.PI*q);}
    else if(this.pose==='rub'){frame=24+Math.floor(age/230)%4;flip=this.direction===1;}
    else if(this.pose==='lie'){frame=28+Math.min(3,Math.floor(age/300));flip=this.direction===1;}
    else if(this.pose==='sleep'){frame=32+Math.floor(age/540)%4;flip=this.direction===1;}
    return {...this.position,direction:this.direction,pose:this.pose,frame,flip,lift};
  }
}
