const detailedOutfits={
  'owner-monk':'พระ',
  'owner-volt':'นักสำรวจโวลต์',
  'owner-woodland':'หุ่นไม้ใบมอส',
} as const;
export const OUTFITS={
  'gardener-man':'ชาวสวนชาย','gardener-woman':'ชาวสวนหญิง',
  'owner-man':'เจ้าของฟาร์มชาย','owner-woman':'เจ้าของฟาร์มหญิง',
  ...detailedOutfits,
} as const;
export type Outfit=keyof typeof OUTFITS;
export const isDetailedOutfit=(id:string):boolean=>Object.hasOwn(detailedOutfits,id);
export const outfitPreview=(id:string):string=>'/assets/characters/'+(id==='gardener-man'?'farmer':id)+(isDetailedOutfit(id)?'-preview':'')+'.png';
