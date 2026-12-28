import { plotCapacity } from '../simulation/farming';
import { ANIMAL_ZONE_HOUSE_LEVEL, ANIMAL_ZONE_PRICES } from '../simulation/management';
import { OUTFITS, isDetailedOutfit, isLegacyOutfit, isNewPremiumOutfit, outfitPreview, type Outfit } from '../simulation/outfits';
import { cottageThumbnail } from '../world/houseArt';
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
  previewAdmin?:boolean;
}
export const MAX_HOUSE_LEVEL=10;
export const houseSaleKey=(level:number)=>'house:house-'+level;
export const housePriceValid=(level:number,price:unknown):price is number=>typeof price==='number'&&Number.isSafeInteger(price)&&price>=(level>=6?1:0);
export const houseSaleOpen=(level:number,sales:Record<string,boolean>)=>level>=6?sales[houseSaleKey(level)]===true:sales[houseSaleKey(level)]!==false;
const money=(value:number)=>value.toLocaleString('th-TH');
const validPrice=(price:unknown):price is number=>typeof price==='number'&&Number.isSafeInteger(price)&&price>=0;
const houseArt=cottageThumbnail;

type Benefit={title:string;detail:string};
export function houseTierBenefits(level:number,prices:Record<string,number>):Benefit[]{
  const previous=level>1?plotCapacity(level-1):0,capacity=plotCapacity(level);
  const rows:Benefit[]=[{title:'พรวนดินและปลูกพืช '+capacity+' ช่อง',
    detail:previous&&capacity>previous?'เพิ่ม '+(capacity-previous)+' ช่องจากระดับก่อนหน้า':'นับรวมฟาร์มตนเองและฟาร์ม Co-op'}];
  if(level>=5)rows[0]={title:'โควตาแปลงยังคง '+capacity+' ช่อง',detail:'ขนาดพื้นที่ปลูกไม่เพิ่มจากระดับ 4'};
  const animalLabels={chicken:'คอกไก่',pig:'คอกหมู',cow:'คอกวัว'} as const;
  for(const kind of ['chicken','pig','cow'] as const){
    if(ANIMAL_ZONE_HOUSE_LEVEL[kind]===level)rows.push({title:'ปลดล็อกสิทธิ์ซื้อ'+animalLabels[kind],
      detail:'ซื้อคอกที่ร้านค้าแยกต่างหาก '+money(ANIMAL_ZONE_PRICES[kind])+' เหรียญ'});
  }
  if(level===2)rows.push({title:'ปลดล็อกการตกปลา',
    detail:'ซื้อเบ็ดไม้และเหยื่อแยกที่ร้านค้า'+(validPrice(prices['wooden-rod'])?' · เบ็ดราคาปกติ '+money(prices['wooden-rod'])+' เหรียญ':'')});
  if(level===3)rows.push({title:'ปลดล็อกสิทธิ์ซื้อที่ขโมยพืช',detail:'ซื้ออุปกรณ์แยกตามชนิดพืชที่ร้านค้า'});
  if(level>=5)rows.push({title:'บ้านระดับสูงสุด',detail:'บ้านมีขนาดใหญ่ที่สุด'});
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
  const {level,gold,prices,tab,saleSettings,previewAdmin=false}=state,next=level+1,cap=plotCapacity(level);
  // Closed/unpriced future tiers are intentionally absent from ordinary player
  // views. An already-owned tier remains visible even when later closed.
  let visibleMax=previewAdmin?MAX_HOUSE_LEVEL:Math.max(level,5);
  if(!previewAdmin)while(visibleMax<MAX_HOUSE_LEVEL&&houseSaleOpen(visibleMax+1,saleSettings)&&housePriceValid(visibleMax+1,prices['house-'+(visibleMax+1)]))visibleMax++;
  const milestones=Array.from({length:visibleMax},(_,i)=>{
    const tier=i+1;
    return '<span data-house-milestone="'+tier+'" class="'+(tier===level?'current':tier<level?'complete':'locked')+'" '+(tier===level?'aria-current="step"':'')+'><b>'+tier+'</b></span>';
  }).join('');
  const upgradePrice=prices['house-'+next],hasUpgrade=level<MAX_HOUSE_LEVEL,hasPreview=next<=visibleMax;
  const saleOpen=houseSaleOpen(next,saleSettings),canBuy=(saleOpen||previewAdmin)&&housePriceValid(next,upgradePrice)&&gold>=upgradePrice;
  const costText=housePriceValid(next,upgradePrice)?money(upgradePrice)+' เหรียญ':'ยังไม่ได้กำหนดราคา';
  const upgradeStatus=!housePriceValid(next,upgradePrice)?'รอกำหนดราคา':!saleOpen&&!previewAdmin?'ยังไม่เปิดขาย':gold<upgradePrice?'ขาดอีก '+money(upgradePrice-gold)+' เหรียญ':!saleOpen?'ทดสอบ Admin':'พร้อมอัปเกรด';
  const nextPanel=hasUpgrade&&hasPreview?'<section class="house-next"><div class="house-section-head"><div><small class="house-eyebrow">ขั้นถัดไป</small><h3>บ้านระดับ '+next+'</h3></div>'+houseArt(next)+'</div>'
    +'<div class="house-capacity"><span>แปลงปัจจุบัน <b>'+cap+'</b></span><span aria-hidden="true">→</span><span>หลังอัปเกรด <b>'+plotCapacity(next)+'</b></span></div>'
    +'<div class="house-cost"><div><small>ราคาอัปเกรด</small><b>'+costText+'</b></div><span class="house-badge '+(canBuy?'available':'unavailable')+'">'+upgradeStatus+'</span></div>'
    +renderBenefits(next,prices)
    +'<button id="upgrade-house" type="button" '+(!canBuy?'disabled':'')+'>อัปเกรดเป็นระดับ '+next+'</button><p class="house-note">อัปเกรดบ้านแบบถาวร โดยไม่เปลี่ยนแปลงสิ่งของหรือข้อมูลฟาร์มเดิม</p></section>'
    :hasUpgrade?'<section class="house-next"><div class="house-section-head"><div><small class="house-eyebrow">ขั้นถัดไป</small><h3>ยังไม่เปิดให้อัปเกรด</h3></div></div><p>รอประกาศเปิดบ้านระดับถัดไป</p></section>'
    :'<section class="house-next house-max"><div class="house-section-head"><div><small>ระดับสูงสุด</small><h3>บ้านระดับสูงสุดแล้ว</h3></div>'+houseArt(level)+'</div>'+renderBenefits(level,prices)+'</section>';
  const roadmap='<section class="house-roadmap"><div class="house-section-head"><div><small class="house-eyebrow">เส้นทางอัปเกรด</small><h3>บ้านทั้ง '+visibleMax+' ระดับ</h3></div></div><ol>'+Array.from({length:visibleMax},(_,i)=>{
    const tier=i+1,p=prices['house-'+tier],status=tier===level?'current':tier<level?'complete':'locked';
    const closed=tier>level&&!houseSaleOpen(tier,saleSettings);
    const priceCaption=tier===1?'บ้านเริ่มต้น':housePriceValid(tier,p)?money(p)+' เหรียญ':'รอกำหนดราคา';
    return '<li class="house-tier '+status+'" data-house-tier="'+tier+'"><span class="house-tier-number">'+tier+'</span><div><b>ระดับ '+tier+' · '+plotCapacity(tier)+' ช่อง</b><small>'+ (tier>=6?'อัปเกรดรูปลักษณ์บ้าน':tierSummary(tier))+'</small><small>'+priceCaption+'</small></div><span class="house-badge '+status+'">'+(tier===level?'ปัจจุบัน':tier<level?'ผ่านแล้ว':closed?'ปิดขาย':tier===next?'ถัดไป':'ยังไม่ถึง')+'</span></li>';
  }).join('')+'</ol></section>';
  return '<div class="house-menu"><div class="house-overview">'+houseArt(level)+'<div class="house-overview-main"><small class="house-eyebrow">บ้านของคุณ</small><h3>บ้านระดับ <strong data-house-current="'+level+'">'+level+'</strong> <span>/ '+visibleMax+'</span></h3><div class="house-milestones" aria-label="เส้นทางอัปเกรดบ้าน">'+milestones+'</div><p>แปลงปลูกสูงสุด <b>'+cap+' ช่อง</b> รวมทุกฟาร์ม</p></div><div class="house-wallet"><small>เหรียญของคุณ</small><strong>🪙 '+money(gold)+'</strong></div></div>'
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
