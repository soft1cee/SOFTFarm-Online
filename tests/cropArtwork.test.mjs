import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const src=await fs.readFile(new URL('../src/world/cropArtwork.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const art=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const ids=['turnip','carrot','potato','tomato','pumpkin'];
assert.equal(art.cropArtFrame(null,false,0),null);
assert.equal(art.cropArtFrame('seed',false,1),0);
assert.equal(art.cropArtFrame('seed',true,.05),1);
assert.equal(art.cropArtFrame('seed',true,.1),2);
assert.equal(art.cropArtFrame('sprout',true,.2),3);
assert.equal(art.cropArtFrame('sprout',true,.32),4);
assert.equal(art.cropArtFrame('sprout',true,.44),5);
assert.equal(art.cropArtFrame('growing',true,.55),6);
assert.equal(art.cropArtFrame('growing',true,.66),7);
assert.equal(art.cropArtFrame('growing',true,.77),8);
assert.equal(art.cropArtFrame('growing',true,.89),9);
assert.equal(art.cropArtFrame('growing',true,1.2),9,'no ready sprite ahead of FarmingState.stage');
assert.equal(art.cropArtFrame('ready',true,1),10);
const result={};
for(const id of ids){
  const frames=[];
  for(let i=0;i<=10;i++){
    const f=art.cropArtwork(id,i);
    assert.strictEqual(art.cropArtwork(id,i),f,'art is cached and reused');
    assert(f.length>0);
    for(const m of f){assert(Number.isInteger(m.x)&&Number.isInteger(m.y)&&Number.isInteger(m.w));assert(m.x>=0&&m.y>=0&&m.x+m.w<=32&&m.y<40&&m.w>0&&m.alpha>0&&m.alpha<=1);}
    frames.push(f);
  }
  assert.equal(new Set(frames.map(x=>JSON.stringify(x))).size,11,id+' visual frames are all distinct');
  result[id]=frames;
  console.log('PASS',id,'all 11 visual states are distinct/anchored and cached');
}
assert.equal(new Set(ids.map(x=>JSON.stringify(result[x][10]))).size,ids.length,'all mature crops have unique art');
if(process.env.CROP_ART_SETS)await fs.writeFile(process.env.CROP_ART_SETS,JSON.stringify(result));
console.log('PASS existing stage boundary gates; no new gameplay or save logic');
