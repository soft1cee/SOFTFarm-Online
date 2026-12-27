/** Purely cosmetic equipment, all sharing the existing one-at-a-time effect slot. */
export const FASHION_EFFECTS = {
  wing01: {name:'Wing01',icon:'🪽'},
  wing02: {name:'Wing02',icon:'🪽'},
  'firefly-aura': {name:'หิ่งห้อยทองคำ',icon:'✨'},
  'sakura-wings': {name:'ปีกซากุระ',icon:'🌸'},
  'star-halo': {name:'มงกุฎดารา',icon:'👑'},
} as const;
export type FashionEffectId=keyof typeof FASHION_EFFECTS;
export type NewFashionEffectId=Exclude<FashionEffectId,'wing01'|'wing02'>;
export function fashionEffect(value:unknown,legacy=false):FashionEffectId|null{
  if(typeof value==='string'&&Object.hasOwn(FASHION_EFFECTS,value))return value as FashionEffectId;
  return value===true||legacy?'wing01':null;
}
export const fashionNames=Object.fromEntries(Object.entries(FASHION_EFFECTS).map(([id,item])=>[id,item.name]));
export const newFashion=(id:FashionEffectId):id is NewFashionEffectId=>id!=='wing01'&&id!=='wing02';
