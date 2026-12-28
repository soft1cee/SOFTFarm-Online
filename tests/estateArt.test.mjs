import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const source=await fs.readFile(new URL('../src/world/houseArt.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {cottageSpan,cottageArtwork,cottageThumbnail}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const seen=new Set();let previousTop=0;
for(let l=5;l<=10;l++){
 const w=cottageSpan(l),marks=cottageArtwork(w,l),rects=marks.filter(m=>m.kind==='rect');
 assert.equal(w,416);
 assert.equal(cottageArtwork(w,l),marks);
 const top=Math.min(...rects.map(m=>m.y)); assert(top>=-300&&top<previousTop); previousTop=top;
 assert(rects.every(m=>m.x>=-8&&m.x+m.w<=w+8&&m.y+m.h<=140));
 const center=rects.filter(m=>m.x<=w/2&&m.x+m.w>w/2&&m.alpha===1);
 for(let y=Math.min(...center.map(m=>m.y));y<123;y++)assert(center.some(m=>m.y<=y&&m.y+m.h>y),`level ${l}: center gap at ${y}`);
 const signature=JSON.stringify(marks.map(({color,...m})=>m));assert(!seen.has(signature));seen.add(signature);
 assert(cottageThumbnail(l).includes('class="house-art"'));
 console.log('PASS',l,marks.length,'roof top',top);
}
assert.notEqual(cottageThumbnail(5),cottageThumbnail(10));
assert.equal(cottageThumbnail(10),cottageThumbnail(11));
assert.equal(cottageSpan(99),416);
if(process.env.HOUSE_ART_HTML)await fs.writeFile(process.env.HOUSE_ART_HTML,`<style>body{background:#b7cb89;margin:24px;color:#46362e;font:24px sans-serif;display:grid;grid-template-columns:repeat(3,430px);gap:20px}figure{margin:0;background:#c0d493;border:2px solid #839e60;padding:6px}.house-art{width:416px;height:390px;object-fit:contain}</style>`+Array.from({length:6},(_,i)=>`<figure><figcaption>Level ${i+5}</figcaption>${cottageThumbnail(i+5)}</figure>`).join(''));
