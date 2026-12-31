import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const read=path=>fs.readFile(new URL('../'+path,import.meta.url),'utf8');
const transpile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const top=data(transpile(await read('src/world/topDown.ts')));
const movement=data(transpile(await read('src/simulation/movement.ts')));
const motion=data(transpile(await read('src/simulation/kittenMotion.ts')).replaceAll("'../world/topDown'","'"+top+"'").replaceAll("'./movement'","'"+movement+"'"));
const {KittenMotion,kittenHome,kittenClear,kittenPath,kittenSegment}=await import(motion);
const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const box=[{x:816-140,y:140,width:280,height:116}];
let now=1;const m=new KittenMotion(()=>.55);m.reset(now,box);
const frames=new Set(),poses=new Set();
for(let i=0;i<6000;i++){
  now+=16;const v=m.step(now,16,box,null);assert(kittenClear(v,box));assert(d(v,kittenHome)<260);assert(v.frame>=0&&v.frame<=35);frames.add(v.frame);poses.add(v.pose);
}
assert(poses.has('walk')||poses.has('run'));assert(frames.size>=4);
console.log('PASS 96 seconds non-owner roam local to house, collision safe, animated');
const wall=[{x:960,y:76,width:16,height:368},{x:960,y:508,width:16,height:860}];
const from={x:880,y:320},to={x:1072,y:320};const way=kittenPath(from,to,wall);
assert(way.length>=3);let last=from;for(const pt of way){assert(kittenSegment(last,pt,wall),'path segment crosses wall');last=pt;}
assert(d(last,to)<1);console.log('PASS nav route around wall through gateway');
const k=new KittenMotion(()=>.55);now=100;k.reset(now,wall,{...from,id:'verified'});
let maxGap=0,poses2=new Set();
// Avatar traverses the gateway and heads far from cottage. Cat follows rather than teleporting.
const waypoints=[{x:880,y:480},{x:1072,y:480},{x:1264,y:320},{x:1584,y:320}];
let avatar={...from,id:'verified'};
for(const pt of waypoints){
  while(d(avatar,pt)>1){
    const dx=pt.x-avatar.x,dy=pt.y-avatar.y,len=Math.hypot(dx,dy),step=Math.min(len,1.68);
    avatar={x:avatar.x+dx/len*step,y:avatar.y+dy/len*step,id:'verified'};
    now+=16;const v=k.step(now,16,wall,avatar);assert(kittenClear(v,wall));maxGap=Math.max(maxGap,d(v,avatar));poses2.add(v.pose);
  }
}
for(let i=0;i<1400;i++){now+=16;const v=k.step(now,16,wall,avatar);assert(kittenClear(v,wall));poses2.add(v.pose);}
assert(d(k.position,avatar)<26,'cat should reach feet');assert(poses2.has('rub'));assert(poses2.has('lie'));assert(poses2.has('sleep'));
console.log('PASS owner follows across gate to distant farm area, rubs and sleeps at feet; max transient gap',Math.round(maxGap));
// A moving owner wakes the kitten, and departure leaves it heading home.
for(let i=0;i<300;i++){avatar.x+=1.68;now+=16;k.step(now,16,wall,avatar);}
assert(d(k.position,avatar)<65);
for(let i=0;i<2500;i++){now+=16;k.step(now,16,wall,null);}
assert(d(k.position,kittenHome)<260);
console.log('PASS wake, follow and return to house when owner leaves Co-op');
