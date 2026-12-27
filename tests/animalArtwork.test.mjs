import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const src=await fs.readFile(new URL('../src/world/animalArtwork.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const art=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const all={};
for(const kind of ['chicken','pig','cow']){
  const poses=[0,1,2].map(pose=>{
    const runs=art.animalArtwork(kind,pose);
    assert.equal(art.animalArtwork(kind,pose),runs);
    assert(runs.length>30);
    for(const r of runs)assert(Number.isInteger(r.x)&&Number.isInteger(r.y)&&Number.isInteger(r.w)&&r.x>=0&&r.y>=0&&r.x+r.w<=art.ANIMAL_ART_WIDTH&&r.y<art.ANIMAL_ART_HEIGHT&&r.alpha>0&&r.alpha<=1);
    return runs;
  });
  assert.equal(new Set(poses.map(JSON.stringify)).size,3);
  all[kind]=poses;
  console.log('PASS',kind,'three distinct cached bounded poses');
}
assert.equal(new Set(Object.values(all).map(x=>JSON.stringify(x[0]))).size,3);
if(process.env.ANIMAL_ART_JSON)await fs.writeFile(process.env.ANIMAL_ART_JSON,JSON.stringify(all));
