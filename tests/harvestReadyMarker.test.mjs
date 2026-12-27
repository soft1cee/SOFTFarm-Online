import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const src=await fs.readFile(new URL('../src/world/harvestReadyMarker.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {needsHarvestMarker,harvestMarkerPixels,HARVEST_MARKER_WIDTH,HARVEST_MARKER_HEIGHT}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const plot={plantedAt:1,wateredAt:2,cropId:'turnip',cropLevel:1,plantedBy:'owner'};
assert.equal(needsHarvestMarker(plot,10,'owner',false,false),true);
assert.equal(needsHarvestMarker(plot,9,'owner',true,false),false);
assert.equal(needsHarvestMarker(plot,10,'other',true,false),false);
assert.equal(needsHarvestMarker(plot,10,'owner',true,true),false);
for(const patch of [{plantedAt:null},{wateredAt:null},{cropId:null},{cropId:'invalid'},{cropLevel:0},{cropLevel:6},{cropLevel:null}]){
  assert.equal(needsHarvestMarker({...plot,...patch},10,'owner',true,false),false);
}
assert.equal(needsHarvestMarker({...plot,plantedBy:undefined},10,'owner',true,false),true);
assert.equal(needsHarvestMarker({...plot,plantedBy:undefined},10,'owner',false,false),false);
let count=0;
harvestMarkerPixels((x,y,c)=>{assert(Number.isInteger(x)&&Number.isInteger(y)&&Number.isInteger(c));assert(x>=0&&x<HARVEST_MARKER_WIDTH&&y>=0&&y<HARVEST_MARKER_HEIGHT);count++;});
assert(count>0);
console.log('PASS valid ready stage only, ownership, pending harvest, malformed/dry crops, bounded shared pixel art.');
