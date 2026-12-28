// Pure geometry checks: no Phaser, no server, no live account required.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const source=await fs.readFile(new URL('../src/world/houseArt.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {cottageSpan,cottageArtwork,cottageThumbnail}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
let previousTop=0;
for(let level=1;level<=5;level++){
  const w=cottageSpan(level),marks=cottageArtwork(w,level);
  assert.equal(w,[160,224,288,352,416][level-1]);
  assert.equal(cottageArtwork(w,level),marks,'geometry is cached for each level');
  const rects=marks.filter(m=>m.kind==='rect');
  const top=Math.min(...rects.map(m=>m.y));
  assert(top<previousTop,'each tier grows upward');previousTop=top;
  assert(top>=-120&&128+top>=0,'all upper art fits map and texture bounds');
  assert(rects.every(m=>m.x>=-8&&m.x+m.w<=w+8&&m.y+m.h<=140),'art fits padded texture');
  // From roof peak to plinth, every center pixel is covered: no floating
  // horizontal gaps between roof, dormer, main wall and stone foundation.
  const centerTop=Math.min(...rects.filter(m=>m.x<=w/2&&m.x+m.w>w/2).map(m=>m.y));
  for(let y=centerTop;y<123;y++)assert(rects.some(m=>m.alpha===1&&m.x<=w/2&&m.x+m.w>w/2&&m.y<=y&&m.y+m.h>y),'centerline connected at '+level+':'+y);
  const thumbnail=cottageThumbnail(level);
  assert(thumbnail.includes('data:image/svg+xml,'));
  assert(thumbnail.includes('class="house-art"'));
  console.log('PASS: level',level,'span',w,'roof top',top,'world top',top+128,'marks',marks.length);
}
const farm=await fs.readFile(new URL('../src/scenes/FarmScene.ts',import.meta.url),'utf8');
assert(farm.includes('const span=cottageSpan(level),x=816-span/2,y=128;'));
assert(farm.includes('this.houseBlocker={x,y:y+12,width:span,height:116};'));
assert(farm.includes('this.add.rectangle(0,-4,span,132,0,0).setOrigin(0)'));
assert(farm.includes('new Phaser.Geom.Rectangle(this.houseBlocker.x,this.houseBlocker.y-16,this.houseBlocker.width,132)'));
assert(farm.includes('if(!this.textures.exists(key))'),'texture rendered once per tier');
console.log('PASS: all five original footprint sizes, hitbox, collision and cached texture');
