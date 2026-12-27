import { plotCapacity } from '../simulation/farming';
import { ANIMAL_ZONE_HOUSE_LEVEL, ANIMAL_ZONE_PRICES } from '../simulation/management';
import { OUTFITS, isDetailedOutfit, isLegacyOutfit, isNewPremiumOutfit, outfitPreview, type Outfit } from '../simulation/outfits';
import './houseMenu.css';

export type HouseTab='upgrade'|'characters';
interface HouseMenuState {
  level:number;
  gold:number;
  outfit:Outfit;
  unlocked:readonly string[];
  prices:Record<string,number>;
  saleSettings:Record<string,boolean>;
  tab:HouseTab;
}
const MAX_HOUSE_LEVEL=5;
const money=(value:number)=>value.toLocaleString('th-TH');
const validPrice=(price:unknown):price is number=>typeof price==='number'&&Number.isSafeInteger(price)&&price>=0;
const houseArt=(level:number)=>'<svg class="house-art" viewBox="0 0 100 76" aria-hidden="true" shape-rendering="crispEdges"><path d="M20 61h60v7H20z" fill="#14271e" opacity=".65"/><path d="M25 30h50v32H25z" fill="#c39a65" stroke="#523b2a" stroke-width="4"/><path d="M12 34 50 7 88 34v7H12z" fill="#925b43" stroke="#523b2a" stroke-width="3"/><path d="M20 31 50 10 80 31z" fill="#d18c58"/><path d="M22 36h56v3H22z" fill="#f0c777"/><path d="M45 44h12v18H45z" fill="#5b4635"/><path d="M30 43h10v9H30zm30 0h10v9H60z" fill="#73b0aa" stroke="#684936" stroke-width="2"/>'+(level>=3?'<path d="M68 14h8v17h-8z" fill="#795242" stroke="#523b2a" stroke-width="2"/>':'')+(level>=5?'<path d="M50 4v8M8 39h12m60 0h12" stroke="#f4d99a" stroke-width="3"/>':'')+'</svg>';

type Benefit={title:string;detail:string};
export function houseTierBenefits(level:number,prices:Record<string,number>):Benefit[]{
  const previous=level>1?plotCapacity(level-1):0,capacity=plotCapacity(level);
  const rows:Benefit[]=[{title:'พรวนดินและปลูกพืช '+capacity+' ช่อง',
    detail:previous&&capacity>previous?'เพิ่ม '+(capacity-previous)+' ช่องจากระดับก่อนหน้า':'นับรวมฟาร์มตนเองและฟาร์ม Co-op'}];
  if(level===5)rows[0]={title:'โควตาแปลงยังคง '+capacity+' ช่อง',detail:'ขนาดพื้นที่ปลูกไม่เพิ่มจากระดับ 4'};
  const animalLabels={chicken:'คอกไก่',pig:'คอกหมู',cow:'คอกวัว'} as const;
  for(const kind of ['chicken','pig','cow'] as const){
    if(ANIMAL_ZONE_HOUSE_LEVEL[kind]===level)rows.push({title:'ปลดล็อกสิทธิ์ซื้อ'+animalLabels[kind],
      detail:'ซื้อคอกที่ร้านค้าแยกต่างหาก '+money(ANIMAL_ZONE_PRICES[kind])+' เหรียญ'});
  }
  if(level===2)rows.push({title:'ปลดล็อกการตกปลา',
    detail:'ซื้อเบ็ดไม้และเหยื่อแยกที่ร้านค้า'+(validPrice(prices['wooden-rod'])?' · เบ็ดราคาปกติ '+money(prices['wooden-rod'])+' เหรียญ':'')});
  if(level===3)rows.push({title:'ปลดล็อกสิทธิ์ซื้อที่ขโมยพืช',detail:'ซื้ออุปกรณ์แยกตามชนิดพืชที่ร้านค้า'});
  if(level===5)rows.push({title:'บ้านระดับสูงสุด',detail:'บ้านมีขนาดใหญ่ที่สุด'});
  return rows;
}
function renderBenefits(level:number,prices:Record<string,number>):string{
  return '<ul class="house-benefits">'+houseTierBenefits(level,prices).map(item=>'<li><span class="house-benefit-icon" aria-hidden="true">✓</span><div><b>'+item.title+'</b><small>'+item.detail+'</small></div></li>').join('')+'</ul>';
}
function tierSummary(level:number):string{
  switch(level){case 1:return 'เริ่มต้นทำฟาร์ม';
    case 2:return 'คอกไก่ · คอกหมู · ตกปลา';
    case 3:return 'คอกวัว · อุปกรณ์ขโมยพืช';
    case 4:return 'เพิ่มพื้นที่ปลูกอีก 6 ช่อง';
    case 5:return 'บ้านใหญ่ที่สุด · โควตาคงเดิม';
    default:return '';}
}
export function houseMenuMarkup(state:HouseMenuState):string{
  const {level,gold,prices,tab}=state,next=level+1,cap=plotCapacity(level);
  const milestones=Array.from({length:MAX_HOUSE_LEVEL},(_,i)=>{
    const tier=i+1;
    return '<span data-house-milestone="'+tier+'" class="'+(tier===level?'current':tier<level?'complete':'locked')+'" '+(tier===level?'aria-current="step"':'')+'><b>'+tier+'</b></span>';
  }).join('');
  const upgradePrice=prices['house-'+next],hasUpgrade=level<MAX_HOUSE_LEVEL;
  const affordable=validPrice(upgradePrice)&&gold>=upgradePrice;
  const costText=validPrice(upgradePrice)?money(upgradePrice)+' เหรียญ':'ยังไม่ได้ตั้งราคา';
  const upgradeStatus=!validPrice(upgradePrice)?'ยังไม่สามารถอัปเกรดได้':affordable?'พร้อมอัปเกรด':'ขาดอีก '+money(upgradePrice-gold)+' เหรียญ';
  const nextPanel=hasUpgrade?'<section class="house-next"><div class="house-section-head"><div><small class="house-eyebrow">ขั้นต่อไป</small><h3>บ้านระดับ '+next+'</h3></div>'+houseArt(next)+'</div>'
    +'<div class="house-capacity"><span>แปลงปัจจุบัน <b>'+cap+'</b></span><span aria-hidden="true">→</span><span>หลังอัปเกรด <b>'+plotCapacity(next)+'</b></span></div>'
    +'<div class="house-cost"><div><small>ค่าอัปเกรด</small><b>'+costText+'</b></div><span class="house-badge '+(affordable?'available':'unavailable')+'">'+upgradeStatus+'</span></div>'
    +renderBenefits(next,prices)
    +'<button id="upgrade-house" type="button" '+(!affordable?'disabled':'')+'>อัปเกรดเป็นระดับ '+next+'</button><p class="house-note">การปลดล็อกสิทธิ์ซื้อสัตว์ คอก และอุปกรณ์ ไม่ได้มอบสินค้าให้ฟรี</p></section>'
    :'<section class="house-next house-max"><div class="house-section-head"><div><small>สำเร็จแล้ว</small><h3>บ้านระดับสูงสุด</h3></div>'+houseArt(level)+'</div>'+renderBenefits(level,prices)+'</section>';
  const roadmap='<section class="house-roadmap"><div class="house-section-head"><div><small class="house-eyebrow">เส้นทางการพัฒนา</small><h3>บ้านทั้ง 5 ระดับ</h3></div></div><ol>'+Array.from({length:MAX_HOUSE_LEVEL},(_,i)=>{
    const tier=i+1,p=prices['house-'+tier],status=tier===level?'current':tier<level?'complete':'locked';
    const priceCaption=tier===1?'บ้านเริ่มต้น':validPrice(p)?money(p)+' เหรียญ':'ไม่ทราบราคา';
    return '<li class="house-tier '+status+'" data-house-tier="'+tier+'"><span class="house-tier-number">'+tier+'</span><div><b>ระดับ '+tier+' · '+plotCapacity(tier)+' ช่อง</b><small>'+tierSummary(tier)+'</small><small>'+priceCaption+'</small></div><span class="house-badge '+status+'">'+(tier===level?'ปัจจุบัน':tier<level?'ผ่านแล้ว':tier===next?'ถัดไป':'ยังไม่ถึง')+'</span></li>';
  }).join('')+'</ol></section>';
  return '<div class="house-menu"><div class="house-overview">'+houseArt(level)+'<div class="house-overview-main"><small class="house-eyebrow">บ้านของฉัน</small><h3>บ้านระดับ <strong data-house-current="'+level+'">'+level+'</strong> <span>/ '+MAX_HOUSE_LEVEL+'</span></h3><div class="house-milestones" aria-label="ความคืบหน้าบ้าน">'+milestones+'</div><p>พรวนและปลูกได้ <b>'+cap+' ช่อง</b> รวมทุกฟาร์ม</p></div><div class="house-wallet"><small>เหรียญของคุณ</small><strong>🪙 '+money(gold)+'</strong></div></div>'
    +'<nav class="house-tabs" aria-label="เมนูบ้าน"><button type="button" data-house-tab="upgrade" aria-pressed="'+(tab==='upgrade')+'">อัปเกรดบ้าน</button><button type="button" data-house-tab="characters" aria-pressed="'+(tab==='characters')+'">ตัวละคร</button></nav><p id="house-result" role="status" aria-live="polite"></p>'
    +(tab==='upgrade'?'<div class="house-upgrade-layout">'+nextPanel+roadmap+'</div>':wardrobeMarkup(state))+'</div>';
}
function wardrobeMarkup(state:HouseMenuState):string{
  const {outfit,unlocked,prices,saleSettings,gold}=state;
  return '<section class="house-wardrobe"><div class="house-section-head"><div><small class="house-eyebrow">สไตล์ของคุณ</small><h3>คลังตัวละคร</h3><p>ตัวละครที่ปลดล็อกแล้วเปลี่ยนได้ฟรี</p></div><div class="house-badge available">กำลังใช้ '+OUTFITS[outfit]+'</div></div><div class="house-wardrobe-grid">'+(Object.keys(OUTFITS) as Outfit[]).filter(id=>!isLegacyOutfit(id)||unlocked.includes(id)||id===outfit).map(id=>{
    const premium=id.startsWith('owner-'),owned=!premium||unlocked.includes(id),selected=id===outfit;
    const price=prices['character-'+id],saleClosed=!owned&&(isNewPremiumOutfit(id)?saleSettings['character:'+id]!==true:saleSettings['character:'+id]===false);
    const missingPrice=!owned&&!validPrice(price);
    const insufficient=!owned&&validPrice(price)&&gold<price;
    const disabled=selected||saleClosed||missingPrice||insufficient;
    const badge=selected?'กำลังใช้':owned?(premium?'เป็นเจ้าของแล้ว':'ฟรี'):saleClosed?'ปิดขาย':missingPrice?'ยังไม่ตั้งราคา':'ต้องปลดล็อก';
    const label=selected?'ใช้งานอยู่':owned?'เลือกตัวละคร':saleClosed?'ปิดขาย':missingPrice?'ยังซื้อไม่ได้':insufficient?'เหรียญไม่พอ':'ซื้อและเลือกใช้';
    const cost=owned?'เปลี่ยนได้ฟรี':validPrice(price)?'🪙 '+money(price)+' เหรียญ':'ไม่ทราบราคา';
    return '<article class="house-character '+(selected?'selected':owned?'owned':'locked')+'" data-character-id="'+id+'"><div class="house-character-art"><span class="house-badge '+(selected?'current':owned?'available':'locked')+'">'+badge+'</span><span class="house-character-preview '+(isDetailedOutfit(id)?'detailed':'')+'" style="background-image:url(\''+outfitPreview(id)+'\')" aria-hidden="true"></span></div><div class="house-character-info"><b>'+OUTFITS[id]+'</b><small>'+cost+'</small></div><button type="button" data-outfit="'+id+'" '+(disabled?'disabled':'')+'>'+label+'</button></article>';
  }).join('')+'</div><p class="house-note">การเลือกตัวละครที่ซื้อสำเร็จจะสวมใส่ให้ทันที · ราคาตามข้อมูลร้านค้า</p></section>';
}
export function houseCelebrationMarkup(level:number,prices:Record<string,number>):string{
  return '<div class="house-celebration-backdrop"><section class="house-celebration" role="dialog" aria-modal="true" aria-labelledby="house-celebration-title">'
    +'<div class="house-celebration-spark" aria-hidden="true">✦ ✧ ✦</div>'+houseArt(level)
    +'<small class="house-eyebrow">อัปเกรดสำเร็จ!</small><h2 id="house-celebration-title">ยินดีด้วย! บ้านระดับ '+level+'</h2>'
    +'<p>บ้านของคุณได้รับการอัปเกรดเรียบร้อยแล้ว</p>'+renderBenefits(level,prices)
    +'<button type="button" id="house-celebration-close">เยี่ยมเลย!</button></section></div>';
}
