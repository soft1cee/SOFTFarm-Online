import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const source=await fs.readFile(new URL('../src/world/meadowArt.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
// The geometry helper is pure; only rendering helpers require Phaser.
const code=compiled.replace(/import .*from ['"].*['"];\r?\n/g,'');
const {pondBanks}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const legacy=[];
for(let y=-136;y<=136;y+=4){
 const half=Math.round(182*Math.sqrt(1-(y/140)**2)+13*Math.sin(y/23)),x=1184+Math.round(17*Math.sin(y/38)),cy=592+y;
 legacy.push({x:x-half,y:cy,width:half*2,height:4});
}
assert.deepEqual(pondBanks(),legacy,'all 69 old collider rectangles stay byte-for-byte equivalent');
const s=await fs.readFile(new URL('../src/scenes/FarmScene.ts',import.meta.url),'utf8');
assert(s.includes('const distance=((x-1184)/225)**2+((y-592)/180)**2;'));
assert(s.includes('return distance>=0.54&&distance<=1.10;'));
assert(s.includes('this.blockers.push(...lake(this));'));
assert(s.includes('this.drawOwnSoilHighlight(soil,plot.plantedAt===null);'));
assert(s.includes('this.add.image(0,0,tilledArt(this,pending?.action===\'water\'))'));
console.log('PASS: original 69 pond collider rows, original fishing eligibility, distinct wet/owned-soil visuals');
