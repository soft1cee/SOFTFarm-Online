import { FASHION_EFFECTS,FASHION_RARITIES,GACHA_FASHION_IDS,type GachaFashionId } from '../simulation/fashionEffects';
import { grantFashionPreview } from './grantFashionPreview';

/** Mirrors the authoritative tier weights, not a per-item chance. Empty
 * tiers are excluded and the remaining weights are normalized. */
export const GACHA_TIER_WEIGHTS={common:60,rare:28,epic:10,legendary:2} as const;
export type FashionRarity=keyof typeof GACHA_TIER_WEIGHTS;
export const RARITY_LABELS:Record<FashionRarity,string>={common:'Common',rare:'Rare',epic:'Epic',legendary:'Legendary'};
const rarities=Object.keys(GACHA_TIER_WEIGHTS) as FashionRarity[];
export function fashionRarity(id:string):FashionRarity|undefined{
  if(id==='santa-hat')return 'rare';
  return Object.hasOwn(FASHION_EFFECTS,id)?FASHION_EFFECTS[id as keyof typeof FASHION_EFFECTS].rarity:undefined;
}
export function rarityBadge(rarity:FashionRarity):string{
  return '<span class="fashion-rarity" data-rarity-label="'+rarity+'">'+RARITY_LABELS[rarity]+' · '+FASHION_RARITIES[rarity].label+'</span>';
}
export function gachaTierOdds(owned:(id:GachaFashionId)=>boolean){
  const counts=Object.fromEntries(rarities.map(r=>[r,0])) as Record<FashionRarity,number>;
  for(const id of GACHA_FASHION_IDS)if(!owned(id))counts[FASHION_EFFECTS[id].rarity]++;
  const total=rarities.reduce((n,r)=>n+(counts[r]?GACHA_TIER_WEIGHTS[r]:0),0);
  return rarities.map(r=>({rarity:r,remaining:counts[r],odds:total&&counts[r]?GACHA_TIER_WEIGHTS[r]*100/total:0}));
}
const pct=(value:number)=>value.toLocaleString('en-US',{maximumFractionDigits:2})+'%';
/** Hand-built farm warehouse crate. Lid and subtle interior light animate
 * independently, without a casino reel or artificial near-miss. */
function woodenCrate(animated=false):string{
  return `<svg class="fashion-crate ${animated?'opening':''}" viewBox="0 0 96 84" aria-hidden="true" shape-rendering="crispEdges">
    <rect x="10" y="72" width="76" height="6" rx="2" fill="#13231c" opacity=".55"/>
    <g class="crate-shake">
      <rect x="14" y="34" width="68" height="38" fill="#4c3427"/><rect x="17" y="38" width="62" height="31" fill="#9f673c"/>
      <rect x="18" y="39" width="60" height="8" fill="#c18a4e"/><rect x="18" y="49" width="60" height="8" fill="#b17b43"/><rect x="18" y="59" width="60" height="8" fill="#9b6439"/>
      <path d="M18 47h60M18 57h60" stroke="#795034" stroke-width="2"/>
      <path d="M24 40h19m11 11h18m-39 10h22" stroke="#d8a569" stroke-width="1"/>
      <path d="M15 36h8v36h-8zM73 36h8v36h-8z" fill="#4f514b"/><path d="M18 38h2v31h-2zM76 38h2v31h-2z" fill="#a9a28a"/>
      <rect x="41" y="39" width="14" height="13" fill="#594c36"/><rect x="43" y="40" width="10" height="9" fill="#c4a467"/><rect x="47" y="43" width="2" height="4" fill="#565139"/>
      <g class="crate-interior"><rect x="25" y="29" width="46" height="11" fill="#ffeab6" opacity=".9"/><path d="M24 37 12 9h72L72 37Z" fill="#ffdb87" opacity=".22"/><path d="M39 36 34 14h28l-5 22z" fill="#fff3c1" opacity=".35"/></g>
      <g class="crate-lid"><path d="M11 27 18 17h60l7 10v12H11z" fill="#4e3829"/><path d="M14 27 21 20h54l7 7v9H14z" fill="#ba824b"/><path d="M20 22h56l5 6H15z" fill="#d7a365"/><path d="M14 31h68v3H14z" fill="#956337"/>
      <path d="M16 26 21 19h5l-5 7v12h-5zM70 19h5l6 7v12h-6V26z" fill="#56574e"/><path d="M18 28h2v7h-2zM77 28h2v7h-2z" fill="#b2aa90"/>
      <rect x="43" y="30" width="10" height="8" fill="#e0bf7d"/><rect x="46" y="32" width="4" height="3" fill="#5f543a"/></g>
    </g></svg>`;
}
export function fashionGachaMarkup(input:{gold:number;price:number|null;saleOpen:boolean;admin:boolean;owned:(id:GachaFashionId)=>boolean;busy:boolean;locked:boolean;lockedReason?:string;animating?:boolean;last?:GachaFashionId;message?:string;error?:boolean}):string{
  const {gold,price,saleOpen,admin,owned,busy,locked,lockedReason,animating,last,message,error}=input;
  const count=GACHA_FASHION_IDS.filter(owned).length,complete=count===GACHA_FASHION_IDS.length;
  const odds=gachaTierOdds(owned);
  const closed=!saleOpen&&!admin;
  const buttonCaption=busy?(animating?'กำลังเปิดกล่อง...':'กำลังตรวจสอบ...'):complete?'สะสมครบแล้ว':price===null?'ยังไม่เปิดให้สุ่ม':closed?'ปิดให้สุ่มชั่วคราว':locked?(lockedReason??'กลับฟาร์มของตัวเองก่อน'):gold<price?'ทองไม่เพียงพอ':'เปิดกล่อง · 🪙 '+price.toLocaleString('th-TH');
  return `<div class="fashion-gacha">
    <header class="gacha-hero"><div><span class="gacha-kicker">✧ SOFTFARM COLLECTION</span><h3>กล่องสุ่ม</h3><p>ตกแต่งตัวละครด้วยแฟชั่น ${GACHA_FASHION_IDS.length} แบบ ไม่มีพลังพิเศษ · ใช้ทองในเกมเท่านั้น</p></div><div class="gacha-wallet"><small>ทองของฉัน</small><strong>🪙 ${gold.toLocaleString('th-TH')}</strong><small>สะสมแล้ว ${count}/${GACHA_FASHION_IDS.length}</small></div></header>
    <section class="gacha-summary"><div class="gacha-progress"><span style="width:${count/GACHA_FASHION_IDS.length*100}%"></span></div><div class="gacha-confirm"><span>${price===null?'ยังไม่เปิดให้สุ่ม · รอผู้ดูแลตั้งราคา':closed?'กล่องสุ่มยังปิดอยู่':!saleOpen&&admin?'ปิดให้ผู้เล่นทั่วไป · โหมดทดสอบผู้ดูแล':'ไม่ซ้ำ · 1 กล่องรับ 1 ชิ้น'}</span><button type="button" data-gacha-draw ${busy||locked||closed||complete||price===null||gold<price?'disabled':''}>${buttonCaption}</button></div></section>
    <section class="gacha-rates"><h4>โอกาสได้รับตามระดับ (จากของที่ยังไม่มี)</h4><div class="gacha-odds-grid">${odds.map(({rarity,remaining,odds})=>`<div class="gacha-odds" data-rarity="${rarity}" data-tier-odds="${rarity}">${rarityBadge(rarity)}<b>${pct(odds)}</b><small>เหลือ ${remaining} แบบ</small></div>`).join('')}</div><p>เมื่อสะสมระดับใดครบ โอกาสของระดับนั้นจะกระจายไปยังระดับที่เหลือ</p></section>
    ${last?`<button class="gacha-latest" type="button" data-gacha-latest>ดูรางวัลล่าสุด</button>`:''}
    ${message?`<p class="gacha-feedback ${error?'error':''}" role="status"></p>`:''}
    <section class="gacha-catalog" aria-label="แฟชั่นทั้งหมด"><div class="gacha-catalog-head"><h4>คอลเลกชันทั้งหมด</h4><span>ครบแล้ว ${count}/${GACHA_FASHION_IDS.length}</span></div><div class="gacha-cards">${GACHA_FASHION_IDS.map(id=>{const item=FASHION_EFFECTS[id],has=owned(id);return `<article class="gacha-card ${has?'owned':''}" data-rarity="${item.rarity}" data-gacha-id="${id}" data-owned="${has}"><div class="gacha-card-art">${grantFashionPreview(id,item.icon)}<span class="gacha-owned">${has?'✓ มีแล้ว':'ยังไม่มี'}</span></div><b>${item.name}</b>${rarityBadge(item.rarity)}</article>`;}).join('')}</div></section>
    <button type="button" class="gacha-back" data-gacha-back>ปิดกล่องสุ่ม</button>
  </div>`;
}

/** Native modal lives outside the scrollable catalog so background updates
 * cannot restart the animation or expose a reward early. */
export function openFashionReveal(item:GachaFashionId,animated:boolean,actions:{skip:()=>void;inventory:()=>void;dismiss:()=>void}){
  const dialog=document.createElement('dialog');
  const effect=FASHION_EFFECTS[item];
  dialog.className='fashion-reveal-dialog';
  dialog.dataset.rarity=effect.rarity;
  dialog.setAttribute('aria-labelledby','fashion-prize-title');
  const reveal=()=>{
    if(!dialog.isConnected)return;
    dialog.dataset.phase='revealed';
    dialog.innerHTML=`<section class="gacha-reveal" aria-live="polite"><span class="prize-kicker">SOFTFARM COLLECTION</span><div class="prize-stage"><div class="prize-rays" aria-hidden="true"></div><div class="gacha-reveal-art">${grantFashionPreview(item,effect.icon)}</div></div><div class="prize-description"><small>ได้รับไอเทมใหม่!</small><h2 id="fashion-prize-title">${effect.name}</h2>${rarityBadge(effect.rarity)}<p>เพิ่มลงในกระเป๋าของคุณแล้ว</p></div><div class="prize-actions"><button type="button" data-gacha-dismiss>เก็บไว้ก่อน</button><button type="button" data-gacha-inventory>ดูกระเป๋า / สวมใส่</button></div></section>`;
    dialog.querySelector<HTMLButtonElement>('[data-gacha-dismiss]')!.onclick=actions.dismiss;
    dialog.querySelector<HTMLButtonElement>('[data-gacha-inventory]')!.onclick=actions.inventory;
    dialog.querySelector<HTMLButtonElement>('[data-gacha-dismiss]')!.focus();
  };
  const close=()=>{if(dialog.open)dialog.close();dialog.remove();};
  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    if(dialog.dataset.phase==='opening')actions.skip();else actions.dismiss();
  });
  document.body.append(dialog);
  if(animated){
    dialog.dataset.phase='opening';
    dialog.innerHTML=`<section class="gacha-mystery" aria-live="polite"><span class="prize-kicker">SOFTFARM COLLECTION</span><h2 id="fashion-prize-title">กำลังเปิดกล่องสุ่ม</h2><div class="prize-stage"><div class="prize-flash" aria-hidden="true"></div><div class="gacha-crate-art" aria-hidden="true">${woodenCrate(true)}</div></div><p>มาลุ้นไอเทมใหม่กัน!</p><button type="button" data-gacha-skip>ข้ามแอนิเมชัน</button></section>`;
    dialog.querySelector<HTMLButtonElement>('[data-gacha-skip]')!.onclick=actions.skip;
    dialog.showModal();
  }else{dialog.showModal();reveal();}
  return {dialog,reveal,close};
}
