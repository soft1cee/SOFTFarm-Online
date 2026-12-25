import { CROPS, HOES, cropName, type CropId, type FarmingState, type Tool } from '../simulation/farming';
import type { AnimalKind } from '../simulation/management';
import './toolSlots.css';

export const hasThief=(farm:FarmingState):boolean=>CROPS.some(c=>farm.productCount("crop-thief-"+c.id)>0);

export function toolChoices(farm:FarmingState) {
  return {
    hoe:farm.hoeInventory.filter(id=>farm.hoeCharges[id]>0),
    seed:farm.seedVariants().filter(seed=>farm.seedCount(seed.id)>0),
    feed:(['chicken','pig','cow'] as const).filter(id=>farm.productCount(id+'-feed')>0),
    steal:CROPS.filter(crop=>farm.productCount('crop-thief-'+crop.id)>0),
  };
}

export function visibleTools(farm:FarmingState,animalsUnlocked:boolean):Tool[]{
  return (['hoe','seed','water','harvest','feed','steal','fish'] as Tool[]).filter(tool=>
    (tool!=='fish'||farm.productCount('wooden-rod')>0) &&
    (tool!=='steal'||hasThief(farm)) && (tool!=='feed'||animalsUnlocked));
}

export function toolSlots(farm:FarmingState,feed:AnimalKind,thief:CropId,open:Tool|null, animalsUnlocked:boolean):string {
  const seed=farm.seedVariants().find(s=>s.id===farm.selectedSeedId)??farm.seedVariants()[0]!;
  const feedName=(kind:AnimalKind)=>kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว';
  const thiefCount=(crop:CropId)=>farm.productCount('crop-thief-'+crop);
  const choices=toolChoices(farm);
  const slots:Array<{tool:Tool;icon:string;label:string;menu:string}>=[
    {tool:'hoe',icon:'⛏️',label:HOES[farm.hoeId].name,menu:farm.hoeInventory.some(id=>farm.hoeCharges[id]>0)?farm.hoeInventory.filter(id=>farm.hoeCharges[id]>0).map(id=>`<button data-select-hoe="${id}">${HOES[id].name}<small>เหลือ ${farm.hoeCharges[id]} ครั้ง</small></button>`).join(''):''},
    {tool:'seed',icon:'🌱',label:`${cropName(seed.cropId)} Lv.${seed.level}`,menu:farm.seedVariants().filter(s=>farm.seedCount(s.id)>0).map(s=>`<button data-select-seed="${s.id}">${cropName(s.cropId)} Lv.${s.level}<small>เหลือ ${farm.seedCount(s.id)}</small></button>`).join('')},
    {tool:'water',icon:'💧',label:'รดน้ำ',menu:''},
    {tool:'harvest',icon:'🧺',label:'เก็บเกี่ยว',menu:''},
    {tool:'feed',icon:'🌾',label:`อาหาร${feedName(feed)}`,menu:(['chicken','pig','cow'] as const).filter(k=>farm.productCount(k+'-feed')>0).map(k=>`<button data-select-feed="${k}">อาหาร${feedName(k)}<small>เหลือ ${farm.productCount(k+'-feed')}</small></button>`).join('')},
    {tool:'steal',icon:'🧤',label:`ขโมย ${thiefCount(thief)>0?cropName(thief):'พืช'}`,menu:CROPS.filter(c=>thiefCount(c.id)>0).map(c=>`<button data-select-thief="${c.id}">ขโมย${c.name}<small>เหลือ ${thiefCount(c.id)}</small></button>`).join('')||'<small>ซื้อที่ขโมยพืชในร้านค้า</small>'},
    {tool:'fish',icon:'<img class="fishing-icon" src="/assets/fishing/wooden-rod.png" alt="" width="24" height="24">',label:'เบ็ดตกปลา',menu:''}
  ];
  return `<div class="tools" aria-label="อุปกรณ์ฟาร์ม">${slots.map((s,i)=>({...s,i,menu:s.tool in choices && choices[s.tool as keyof typeof choices].length>1?s.menu:''})).filter(s=>(s.tool!=="fish"||farm.productCount("wooden-rod")>0)&&(s.tool!=="steal"||hasThief(farm))&&(s.tool!=="feed"||animalsUnlocked)).map((s,index)=>`<div class="tool-slot ${open===s.tool?'open':''}"><button type="button" class="tool ${farm.activeTool===s.tool?'active':''}" data-tool="${s.tool}" aria-label="${s.label} ช่อง ${index+1}" aria-pressed="${farm.activeTool===s.tool}" ${s.menu?`aria-expanded="${open===s.tool}" title="ชี้หรือกดเพื่อเลือก"`:''}><span aria-hidden="true">${s.icon}</span><small>${s.label} <kbd>${index+1}</kbd></small></button>${s.menu?`<div class="tool-dropdown" aria-label="เลือก${s.label}">${s.menu}</div>`:''}</div>`).join('')}</div>`;
}
