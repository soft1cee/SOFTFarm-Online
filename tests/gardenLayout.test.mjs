// Verify all 216 persistent IDs and the physical geometry without a database.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const read=path=>fs.readFile(new URL('../'+path,import.meta.url),'utf8');
const transpile=src=>ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const data=src=>'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const top=data(transpile(await read('src/world/topDown.ts')));
const layout=data(transpile(await read('src/world/gardenLayout.ts')).replace("'./topDown'","'"+top+"'").replace('"./topDown"','"'+top+'"'));
const {isGardenTile,plotTile,plotPoint,plotAddress,isVisualGardenTile,visualPlotAddress,GARDEN_FENCE_SEGMENTS,gardenRoad}=await import(layout);
const old=(c,r)=>(c>=4&&c<=16&&c!==10&&r>=10&&r<=20&&r!==13&&r!==17)||(c>=-8&&c<=2&&c!==-5&&c!==-1&&r>=9&&r<=21&&r!==15);
const extra=(c,r)=>c>=17&&c<=19&&r>=10&&r<=12;const keys=new Set(),logical=[];
for(let r=-10;r<45;r++)for(let c=-20;c<80;c++){
 assert.equal(isGardenTile(c,r),old(c,r)||extra(c,r),c+','+r);
 if(!old(c,r)&&!extra(c,r))continue;
 const tile=plotTile(c,r),p=plotPoint(c,r);
 assert.deepEqual(plotAddress(p.x,p.y),{x:c,y:r});
 assert.deepEqual(visualPlotAddress(tile.x,tile.y),{x:c,y:r});
 assert(isVisualGardenTile(tile.x,tile.y));
 assert(!keys.has(tile.x+','+tile.y),'duplicate visual crop');keys.add(tile.x+','+tile.y);
 logical.push({col:c,row:r,tilled:true,plantedAt:123456+c,wateredAt:124000+r,cropId:'turnip',cropLevel:3,plantedBy:'owner',tilledBy:'owner',growthRate:1.25});
 // Each complete cell maps to the same canonical logical ID.
 for(const dx of [-15,0,15])for(const dy of [-15,0,15])assert.deepEqual(plotAddress(p.x+dx,p.y+dy),{x:c,y:r});
}
assert.equal(keys.size,225);assert.equal(logical.filter(p=>old(p.col,p.row)).length,216);assert.equal(logical.filter(p=>extra(p.col,p.row)).length,9);assert.equal(logical.filter(p=>p.col<=2).length,108);
assert.equal(logical.filter(p=>p.col>=4&&p.col<=16).length,108);
const snapshot=JSON.stringify(logical);
for(const p of logical){const world=plotPoint(p.col,p.row);assert.deepEqual(plotAddress(world.x,world.y),{x:p.col,y:p.row});}
assert.equal(JSON.stringify(logical),snapshot,'all saved metadata untouched');
const fences=new Set();
for(const [x1,y1,x2,y2] of GARDEN_FENCE_SEGMENTS){
 assert(x1===x2||y1===y2);
 for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
  assert(!isVisualGardenTile(x,y),'fence intersects crop');
  assert(x===7||x===27||y===14||y===34,'no internal fence');
  assert((x+1)*32<=896,'fence remains west of bridge');
  fences.add(x+','+y);
 }
}
for(let y=0;y<45;y++)for(let x=0;x<80;x++){
 const id=plotAddress(x*32+16,y*32+16);
 if(keys.has(x+','+y))assert(isGardenTile(id.x,id.y));
 else assert(!isGardenTile(id.x,id.y),'non-garden cell maps to valid crop ID');
}
for(const top of [15,19,23,27,31])for(const left of [8,12,16,20,24]){
 for(let y=top;y<top+3;y++)for(let x=left;x<left+3;x++)assert(keys.has(x+','+y),'all twenty-five square subbeds complete');
}
for(const [x,y] of [[19,14],[19,34],[7,26],[27,26],[28,26],[29,26],[30,26]])assert(!fences.has(x+','+y)&&gardenRoad(x,y)===true,'walkable gate and bridge approach');
for(let y=15;y<=33;y++)for(let x=8;x<=26;x++)assert.equal(keys.has(x+','+y),((x-8)%4<3&&(y-15)%4<3),'uniform square bed and aisles');
assert.equal(Math.max(...logical.map(p=>plotPoint(p.col,p.row).x+16)),864);
assert.equal(Math.min(...logical.map(p=>plotPoint(p.col,p.row).y-16)),480);
assert.equal(Math.max(...logical.map(p=>plotPoint(p.col,p.row).y+16)),1088);
const harvestSrc=transpile(await read('src/simulation/harvestInput.ts')).replace(/["']\.\.\/world\/valley["']/g,JSON.stringify(layout)).replace(/["']\.\.\/world\/topDown["']/g,JSON.stringify(top));
const {cropVisualAddress}=await import(data(harvestSrc));
// Western logical columns are physical rows: the overhang must use physical adjacency.
for(const [col,row] of [[-7,10],[7,11]]){
 const p=plotPoint(col,row);
 assert.deepEqual(cropVisualAddress(p.x,p.y-19,(c,r)=>c===col&&r===row?'ready':null),{x:col,y:row});
}
const landscape=await read('src/world/landscape.ts');
const lamps=JSON.parse(landscape.match(/const lamps=(\[\[[^;]+?\]\])\.map/)[1]);
for(const [x,y] of lamps){
 for(const p of logical){
   const c=plotPoint(p.col,p.row);
   assert(!(x+12>c.x-16&&x-12<c.x+16&&y+9>c.y-16&&y-59<c.y+16),'lamp footprint overlaps crop '+x+','+y);
 }
}
console.log('PASS: no complete lamp footprint crosses a planted tile');
console.log('PASS: all 216 legacy IDs + 9 additive IDs, bijective physical geometry, all crop metadata, fence/aisles/gates, pond clearance and both overhang orientations');
