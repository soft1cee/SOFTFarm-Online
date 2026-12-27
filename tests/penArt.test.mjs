// Read-only deterministic art geometry checks; no live service involved.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const source=await fs.readFile(new URL('../src/world/penArt.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {penBarnArtwork,penFenceArtwork,penGateArtwork,penTroughArtwork,PEN_BARN_W,PEN_BARN_H,PEN_BARN_PAD_X,PEN_BARN_PAD_TOP}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
assert.equal(PEN_BARN_W,128);assert.equal(PEN_BARN_H,96);
const within=(marks,x0,y0,x1,y1)=>marks.every(m=>m.kind==='rect'
  ?m.x>=x0&&m.y>=y0&&m.x+m.w<=x1&&m.y+m.h<=y1
  :m.x-m.w/2>=x0&&m.y-m.h/2>=y0&&m.x+m.w/2<=x1&&m.y+m.h/2<=y1);
const variants=new Set();
for(const kind of ['chicken','pig','cow']){
  const marks=penBarnArtwork(kind);
  assert.equal(penBarnArtwork(kind),marks,'memoized art');
  assert(within(marks,-PEN_BARN_PAD_X,-PEN_BARN_PAD_TOP,PEN_BARN_W+PEN_BARN_PAD_X,PEN_BARN_H+8),'no texture clipping');
  assert(within(penTroughArtwork(kind),0,0,38,20),'trough retains original location');
  const rects=marks.filter(m=>m.kind==='rect'&&m.alpha===1),center=PEN_BARN_W/2;
  const top=Math.min(...rects.filter(m=>m.x<=center&&m.x+m.w>center).map(m=>m.y));
  for(let y=top;y<94;y++)assert(rects.some(m=>m.x<=center&&m.x+m.w>center&&m.y<=y&&m.y+m.h>y),kind+' continuous roof/wall/base at '+y);
  variants.add(JSON.stringify(marks));
  console.log('PASS',kind,'grounded barn, original 128x96 footprint, distinct cached art, roof peak',top,'marks',marks.length);
}
assert.equal(variants.size,3);
assert(within(penFenceArtwork(true),0,0,32,32));assert(within(penFenceArtwork(false),0,0,32,32));
assert(within(penGateArtwork(),0,0,32,64));
const farm=await fs.readFile(new URL('../src/scenes/FarmScene.ts',import.meta.url),'utf8');
assert(farm.includes('this.drawPenBarn(kind,left+2,top+1);'));
assert(farm.includes('const gateBlocker:Rect={x:left*TILE_SIZE,y:gate*TILE_SIZE,width:7,height:2*TILE_SIZE};'));
assert(farm.includes('{x:(left+2)*TILE_SIZE,y:(top+1)*TILE_SIZE+12,width:4*TILE_SIZE,height:2*TILE_SIZE+20}'));
assert(farm.includes('const x=(x1+i*dx)*TILE_SIZE,y=(y1+i*dy)*TILE_SIZE;'));
assert(farm.includes('this.add.image(x,y,key).setOrigin(0).setDepth(y+16);'));
assert(farm.includes('baseX=(zone.left+5+(localIndex%4)*2)*TILE_SIZE+16,baseY=(zone.top+5+Math.floor(localIndex/4)*2)*TILE_SIZE+18;'));
const valley=await fs.readFile(new URL('../src/world/valley.ts',import.meta.url),'utf8');
for(const layout of ['chicken:{left:47,top:4,bottom:14','pig:{left:57,top:17,bottom:27','cow:{left:46,top:30,bottom:40'])assert(valley.includes(layout));
console.log('PASS original barn, pen, animal positions, fence/gate and texture dimensions');
