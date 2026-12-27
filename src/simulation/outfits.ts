const legacyDetailedOutfits={
  'owner-monk':'พระ',
  'owner-volt':'นักสำรวจโวลต์',
  'owner-woodland':'หุ่นไม้ใบมอส',
} as const;
export const NEW_PREMIUM_OUTFITS={
  'owner-moonfox':'จิ้งจอกแสงจันทร์',
  'owner-mushroom':'นักเวทเห็ดป่า',
  'owner-starlight':'ชาวสวนสตาร์ไลต์',
  'owner-catroyal':'แมวราชวงศ์ดอกไม้',
} as const;
export const OUTFITS={
  'gardener-man':'ชาวสวนชาย','gardener-woman':'ชาวสวนหญิง',
  'owner-man':'เจ้าของฟาร์มชาย','owner-woman':'เจ้าของฟาร์มหญิง',
  ...NEW_PREMIUM_OUTFITS,...legacyDetailedOutfits,
} as const;
export type Outfit=keyof typeof OUTFITS;
export const isLegacyOutfit=(id:string):boolean=>Object.hasOwn(legacyDetailedOutfits,id);
export const isNewPremiumOutfit=(id:string):boolean=>Object.hasOwn(NEW_PREMIUM_OUTFITS,id);
export const isDetailedOutfit=(id:string):boolean=>isLegacyOutfit(id)||isNewPremiumOutfit(id);
export const outfitPreview=(id:string):string=>'/assets/characters/'+(id==='gardener-man'?'farmer':id)+(isDetailedOutfit(id)?'-preview':'')+'.png';
// Original gardener/owner and legacy premium sheets are 3 columns. New sheets
// add a fourth work pose, without changing any shipped frame numbers or scale.
export const outfitFrame=(id:string,direction:number,movement:number,action=false):number=>
  direction*(isNewPremiumOutfit(id)?4:3)+(action&&isNewPremiumOutfit(id)?3:movement);
