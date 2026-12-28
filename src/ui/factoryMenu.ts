import type { AnimalKind } from '../simulation/management';
import './factoryMenu.css';

export const FACTORY_RECIPES = [
  {kind:'chicken',name:'ไก่',crop:'potato',cropName:'มันฝรั่ง'},
  {kind:'pig',name:'หมู',crop:'carrot',cropName:'แครอท'},
  {kind:'cow',name:'วัว',crop:'turnip',cropName:'หัวผักกาด'},
] as const;
interface FactoryMenuState {
  costs:Record<AnimalKind,number>;
  unlocked:Readonly<Record<AnimalKind,boolean>>;
  stock:(id:string)=>number;
  art:(id:string)=>string;
}
const number=(n:number)=>n.toLocaleString('th-TH');
export function factoryMenuMarkup({costs,unlocked,stock,art}:FactoryMenuState):string {
  const recipes=FACTORY_RECIPES.filter(r=>unlocked[r.kind]).map(r=>{
    const cost=costs[r.kind],available=stock(r.crop),bags=stock(r.kind+'-feed');
    return {...r,cost,available,bags,ready:available>=cost};
  });
  return '<div class="factory-menu"><section class="factory-overview"><div><small class="factory-eyebrow">โรงงานฟาร์ม</small><h3>แปรรูปผลผลิตเป็นอาหารสัตว์</h3><p>ใช้ผลผลิตในกระเป๋า ไม่เสียเหรียญ · ผลิตครั้งละ 1 ถุง</p></div><div class="factory-overview-count"><small>พร้อมผลิต</small><strong>'+recipes.filter(r=>r.ready).length+' / '+recipes.length+' สูตร</strong></div></section>'
    +'<div class="factory-list" data-recipe-count="'+recipes.length+'">'+recipes.map(r=>{
      const missing=Math.max(0,r.cost-r.available);
      const progress=r.cost>0?Math.min(100,Math.max(0,r.available/r.cost*100)):100;
      return '<article class="factory-recipe '+(r.ready?'ready':'short')+'" data-factory-recipe="'+r.kind+'">'
        +'<header class="factory-recipe-head"><span class="factory-animal-art">'+art(r.kind)+'</span><div><small>อาหารสัตว์</small><h3>อาหาร'+r.name+'</h3></div><span class="factory-badge">'+(r.ready?'พร้อมผลิต':'วัตถุดิบไม่พอ')+'</span></header>'
        +'<div class="factory-flow"><div class="factory-ingredient"><small>ใช้วัตถุดิบ</small><span>'+art(r.crop)+'</span><b>'+r.cropName+'</b><strong>'+number(r.cost)+' ชิ้น</strong></div><span class="factory-arrow" aria-hidden="true">→</span><div class="factory-output"><small>ได้รับ</small><span>'+art(r.kind+'-feed')+'</span><b>อาหาร'+r.name+'</b><strong>1 ถุง</strong></div></div>'
        +'<div class="factory-stock"><div><span>'+r.cropName+'ในกระเป๋า</span><b data-factory-input="'+r.kind+'">'+number(r.available)+' ชิ้น</b></div><div class="factory-meter" role="progressbar" aria-label="วัตถุดิบสำหรับผลิตหนึ่งถุง" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(progress)+'"><span style="width:'+progress+'%"></span></div><small>'+(r.ready?(r.cost>0?'ผลิตได้อีก '+number(Math.floor(r.available/r.cost))+' ถุง':'พร้อมผลิต'):'ขาดอีก '+number(missing)+' ชิ้น')+'</small></div>'
        +'<div class="factory-bags"><span>อาหารที่มีอยู่</span><strong data-factory-output="'+r.kind+'">'+number(r.bags)+' ถุง</strong></div>'
        +'<button type="button" data-make-feed="'+r.kind+'" '+(r.ready?'':'disabled')+'>'+(r.ready?'ผลิตอาหาร 1 ถุง':'วัตถุดิบไม่พอ')+'</button></article>';
    }).join('')+'</div><p class="factory-note">อาหารที่ผลิตจะเพิ่มเข้ากระเป๋า ใช้เครื่องมือให้อาหารกับสัตว์ในฟาร์มได้ตามชนิด</p></div>';
}
