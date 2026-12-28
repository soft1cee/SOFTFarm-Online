/** Purely cosmetic equipment, all sharing the existing one-at-a-time effect slot. */
export const FASHION_EFFECTS = {
  wing01: {name:'Wing01',icon:'🪽',rarity:'rare',category:'back'},
  wing02: {name:'Wing02',icon:'🪽',rarity:'epic',category:'back'},
  'firefly-aura': {name:'หิ่งห้อยทองคำ',icon:'✨',rarity:'rare',category:'other'},
  'sakura-wings': {name:'ปีกซากุระ',icon:'🌸',rarity:'epic',category:'back'},
  'star-halo': {name:'มงกุฎดารา',icon:'👑',rarity:'legendary',category:'head'},
  'farm-fashion-straw-hat': {name:'หมวกฟางชาวสวน',icon:'👒',rarity:'common',category:'head'},
  'farm-fashion-leaf-cap': {name:'หมวกใบไม้อ่อน',icon:'🌿',rarity:'common',category:'head'},
  'farm-fashion-berry-beret': {name:'หมวกเบอร์รี',icon:'🍓',rarity:'common',category:'head'},
  'farm-fashion-flower-crown': {name:'มงกุฎดอกไม้',icon:'🌼',rarity:'common',category:'head'},
  'farm-fashion-mushroom-cap': {name:'หมวกเห็ดป่า',icon:'🍄',rarity:'common',category:'head'},
  'farm-fashion-moon-clip': {name:'กิ๊บพระจันทร์',icon:'🌙',rarity:'rare',category:'head'},
  'farm-fashion-fox-ears': {name:'หูจิ้งจอก',icon:'🦊',rarity:'rare',category:'head'},
  'farm-fashion-frost-crown': {name:'มงกุฎน้ำแข็ง',icon:'❄️',rarity:'epic',category:'head'},
  'farm-fashion-woven-basket': {name:'ตะกร้าสาน',icon:'🧺',rarity:'common',category:'back'},
  'farm-fashion-blue-scarf': {name:'ผ้าพันคอนภา',icon:'🧣',rarity:'common',category:'back'},
  'farm-fashion-sprout-pack': {name:'กระเป๋าต้นอ่อน',icon:'🌱',rarity:'common',category:'back'},
  'farm-fashion-butterfly-cape': {name:'ผ้าคลุมปีกผีเสื้อ',icon:'🦋',rarity:'rare',category:'back'},
  'farm-fashion-ladybug-shell': {name:'กระดองเต่าทอง',icon:'🐞',rarity:'rare',category:'back'},
  'farm-fashion-sun-wings': {name:'ปีกสุริยัน',icon:'☀️',rarity:'legendary',category:'back'},
  'farm-fashion-clover-charm': {name:'เครื่องรางใบโคลเวอร์',icon:'🍀',rarity:'common',category:'other'},
  'farm-fashion-tiny-lantern': {name:'โคมไฟจิ๋ว',icon:'🏮',rarity:'common',category:'other'},
  'farm-fashion-rain-cloud': {name:'เมฆฝนจิ๋ว',icon:'🌧️',rarity:'rare',category:'other'},
  'farm-fashion-crystal-orbit': {name:'วงแหวนคริสตัล',icon:'💎',rarity:'epic',category:'other'},
  'farm-fashion-comet-trail': {name:'สายธารดาวหาง',icon:'☄️',rarity:'epic',category:'other'},
  'farm-fashion-galaxy-halo': {name:'วงแหวนจักรวาล',icon:'🌌',rarity:'legendary',category:'other'},
} as const;
export type FashionEffectId=keyof typeof FASHION_EFFECTS;
export type NewFashionEffectId=Exclude<FashionEffectId,'wing01'|'wing02'>;
export function fashionEffect(value:unknown,legacy=false):FashionEffectId|null{
  if(typeof value==='string'&&Object.hasOwn(FASHION_EFFECTS,value))return value as FashionEffectId;
  return value===true||legacy?'wing01':null;
}
export const fashionNames=Object.fromEntries(Object.entries(FASHION_EFFECTS).map(([id,item])=>[id,item.name]));
export const newFashion=(id:FashionEffectId):id is NewFashionEffectId=>id!=='wing01'&&id!=='wing02';

export type FashionRarity='common'|'rare'|'epic'|'legendary';
export const FASHION_RARITIES={
  common:{label:'ทั่วไป',color:'#70b869'},
  rare:{label:'หายาก',color:'#66a9ed'},
  epic:{label:'มหากาพย์',color:'#ba83ea'},
  legendary:{label:'ตำนาน',color:'#f3cb66'},
} as const;
export type GachaFashionId=Extract<FashionEffectId,`farm-fashion-${string}`>;
export const GACHA_FASHION_IDS=Object.freeze((Object.keys(FASHION_EFFECTS) as FashionEffectId[]).filter((id):id is GachaFashionId=>id.startsWith('farm-fashion-')));
export const isGachaFashion=(id:string):id is GachaFashionId=>id.startsWith('farm-fashion-')&&Object.hasOwn(FASHION_EFFECTS,id);
/** One immutable tiny art definition shared by Phaser and all SVG item previews. */
type P=readonly [number,number];
export type FashionMark={kind:'rect';x:number;y:number;w:number;h:number;c:number}
  |{kind:'ellipse';x:number;y:number;w:number;h:number;c:number}
  |{kind:'poly';points:readonly P[];c:number};
const r=(x:number,y:number,w:number,h:number,c:number):FashionMark=>({kind:'rect',x,y,w,h,c});
const e=(x:number,y:number,w:number,h:number,c:number):FashionMark=>({kind:'ellipse',x,y,w,h,c});
const p=(c:number,...points:P[]):FashionMark=>({kind:'poly',points,c});
const diamond=(x:number,y:number,a:number,b:number,c:number)=>p(c,[x,y-b],[x+a,y],[x,y+b],[x-a,y]);
const star=(x:number,y:number,n:number,c:number)=>p(c,[x,y-n],[x+1,y-1],[x+n,y],[x+1,y+1],[x,y+n],[x-1,y+1],[x-n,y],[x-1,y-1]);
const pair=(marks:FashionMark[])=>[...marks,...marks.map(m=>m.kind==='poly'?{...m,points:m.points.map(([x,y])=>[-x,y] as P)}:m.kind==='rect'?{...m,x:-m.x-m.w}:{...m,x:-m.x})];
const blossom=(x:number,y:number,c:number,center:number)=>[
  r(x-2,y-5,4,10,0x665041),r(x-5,y-2,10,4,0x665041),
  r(x-2,y-4,4,8,c),r(x-4,y-2,8,4,c),r(x-1,y-1,2,2,center)
];
const straw:FashionMark[]=[
  p(0x70482e,[-23,2],[-22,-2],[-14,-5],[-11,-15],[-6,-19],[8,-19],[13,-15],[15,-5],[23,-2],[24,3],[17,7],[-17,7]),
  p(0xd6a456,[-21,1],[-14,-4],[-10,-15],[-5,-17],[7,-17],[11,-14],[13,-4],[21,-1],[22,2],[16,5],[-16,5]),
  r(-12,-7,25,4,0x8c5338),r(-11,-6,24,1,0xb56b46),r(-18,1,36,2,0xefcb77),r(-7,-15,13,2,0xf4d88e),r(-10,-12,4,4,0xe7bf71)
];
const leaf:FashionMark[]=[
  p(0x315b3c,[-18,4],[-16,-8],[-9,-15],[2,-17],[12,-24],[14,-13],[20,-7],[20,3],[11,8],[-13,7]),
  p(0x68a65c,[-16,2],[-14,-8],[-7,-13],[3,-15],[11,-21],[11,-12],[17,-7],[18,2],[9,5],[-12,5]),
  p(0x9dc678,[-11,-8],[2,-13],[10,-19],[7,-8],[-3,-4]),r(-17,3,35,2,0x4e8250),
  p(0xcce3a3,[0,-11],[10,-19],[7,-13],[2,-9]),r(-4,-6,2,9,0x3f7147)
];
const berry:FashionMark[]=[
  p(0x633745,[-19,2],[-19,-8],[-13,-15],[-4,-18],[8,-17],[16,-11],[19,-5],[14,4],[-13,6]),
  p(0xb45168,[-17,-1],[-17,-8],[-11,-13],[-3,-16],[7,-15],[14,-10],[16,-5],[12,2],[-12,4]),
  p(0xe07c8a,[-13,-8],[-8,-13],[3,-14],[7,-11],[-5,-9]),r(-14,2,28,3,0x823e55),r(0,-20,3,5,0x60934d),
  r(-3,-7,2,3,0xffdeb2),r(7,-6,2,3,0xffdeb2),r(11,-10,2,2,0xffdeb2)
];
const flower:FashionMark[]=[
  p(0x38583c,[-23,2],[-19,-4],[-11,-8],[0,-10],[12,-8],[20,-4],[23,3],[17,6],[9,1],[-9,1],[-18,6]),
  p(0x71974e,[-21,2],[-15,-5],[-7,-5],[0,-8],[10,-5],[15,-5],[21,2],[15,4],[7,0],[-7,0],[-15,4]),
  ...blossom(-14,-4,0xf4b5aa,0xe7aa4b),...blossom(-4,-8,0xffebc7,0xc78f40),...blossom(7,-7,0xdba9e6,0xffdfa1),...blossom(16,-3,0xffd78b,0xc99146)
];
const mushroom:FashionMark[]=[
  p(0x714c3c,[-22,3],[-19,-8],[-13,-17],[-5,-21],[7,-21],[16,-16],[21,-8],[23,3],[16,7],[-15,7]),
  p(0xca6152,[-20,1],[-17,-8],[-11,-15],[-4,-19],[6,-19],[14,-14],[19,-7],[21,1],[14,4],[-14,4]),
  r(-12,2,25,4,0xe0bb97),r(-10,3,21,2,0xf6dfbd),r(-11,-14,6,4,0xfbeacc),r(4,-16,5,5,0xf9ebcc),r(12,-7,5,4,0xf9e1be),r(-17,-4,4,3,0xf9e1be),r(-1,-7,4,4,0xf9e1be)
];
const moon:FashionMark[]=[
  p(0x745d69,[5,-22],[16,-22],[22,-16],[22,-9],[17,-3],[9,0],[2,-5],[-1,-11]),
  p(0xe8bd68,[5,-20],[13,-20],[18,-15],[19,-9],[15,-5],[8,-2],[3,-6],[1,-10],[7,-8],[12,-11],[13,-15],[10,-18]),
  p(0xffefb6,[5,-19],[10,-19],[8,-17],[5,-13],[2,-11],[3,-15]),r(8,-1,9,3,0x927c68),
  star(-8,-9,4,0x98b8d8),star(20,-24,3,0xffdc87)
];
const fox:FashionMark[]=[
  ...pair([
    p(0x654530,[11,5],[8,-7],[13,-24],[21,-16],[24,-3],[20,5]),
    p(0xc47341,[12,2],[11,-7],[14,-21],[19,-14],[22,-3],[19,3]),
    p(0xf7d0ae,[14,-1],[13,-8],[15,-16],[18,-11],[20,-1]),
    p(0x9e5539,[14,-21],[19,-14],[16,-15])
  ]),r(-12,2,24,3,0x7d4e35)
];
const frost:FashionMark[]=[
  p(0x3b6986,[-21,5],[-18,-13],[-10,-4],[-4,-20],[0,-26],[5,-19],[10,-4],[18,-13],[21,5],[13,8],[-13,8]),
  p(0x7cc6dc,[-19,3],[-17,-9],[-10,-1],[-3,-18],[0,-23],[4,-16],[10,-1],[17,-9],[19,3],[12,6],[-12,6]),
  p(0xe0f7f7,[-1,-20],[-4,-2],[1,2],[4,-3],[1,-13]),diamond(-11,0,4,5,0xc3e9ee),diamond(11,0,4,5,0xc3e9ee),
  r(-14,3,28,2,0xb1e7ee),r(-8,6,16,1,0x4f93b2)
];
const basket:FashionMark[]=[
  p(0x604a35,[-25,-10],[-18,-16],[18,-16],[25,-10],[23,18],[17,22],[-17,22],[-23,18]),
  p(0xb78e55,[-23,-8],[-17,-13],[17,-13],[23,-8],[21,17],[16,20],[-16,20],[-21,17]),
  ...pair([r(17,-10,4,30,0x8f673e),r(20,-8,2,21,0xe1b77b),r(15,-11,8,3,0xe0b67a)]),
  ...[-6,0,6,12].flatMap(y=>[r(-21,y,42,2,0x85613d),r(-20,y+2,40,1,0xe1bd83)]),
  ...pair([r(12,-23,3,15,0x576d46),p(0xc2a25f,[12,-22],[8,-27],[11,-28],[15,-24],[17,-28],[19,-25],[15,-20])])
];
const scarf:FashionMark[]=[
  p(0x31516b,[-20,-17],[23,-15],[25,-7],[18,-2],[15,15],[7,26],[0,19],[-7,5],[-14,21],[-27,22],[-23,14],[-16,-1],[-24,-8]),
  p(0x6295bd,[-18,-14],[21,-12],[22,-7],[16,-2],[13,13],[7,22],[2,18],[-5,2],[-15,19],[-23,20],[-20,14],[-13,-3],[-21,-8]),
  p(0x9bc9de,[-19,-11],[19,-10],[17,-7],[-13,-7]),r(-23,18,10,3,0xcce7ed),r(5,20,5,3,0xbddde7),r(-15,8,3,9,0x46749b)
];
const sprout:FashionMark[]=[
  p(0x345b48,[-23,-11],[-17,-18],[17,-18],[23,-11],[24,15],[17,23],[-17,23],[-24,15]),
  p(0x75a06a,[-21,-10],[-16,-15],[16,-15],[21,-10],[22,14],[16,20],[-16,20],[-22,14]),
  ...pair([r(17,-8,6,24,0x517951),r(18,-7,3,18,0x9cc286),r(14,13,8,3,0xc8ca99)]),
  p(0x536747,[-12,-15],[-7,-24],[0,-21],[8,-27],[17,-25],[14,-17],[3,-15],[-4,-9]),
  p(0xa9c97b,[-8,-15],[-7,-22],[-1,-19],[8,-24],[14,-24],[12,-19],[3,-17],[-4,-12]),
  r(-16,4,32,12,0x527851),r(-14,5,28,8,0x91b877),r(-4,5,8,4,0xd1d6a0)
];
const butterfly:FashionMark[]=[
  ...pair([
    p(0x594268,[0,1],[6,-11],[18,-24],[29,-22],[34,-12],[30,-2],[21,4],[28,12],[23,23],[12,18],[3,9]),
    p(0xc586c8,[3,1],[8,-10],[18,-21],[27,-19],[31,-12],[27,-3],[18,4],[25,12],[21,19],[13,15],[5,8]),
    p(0xecc5e8,[8,-8],[17,-18],[24,-17],[26,-11],[20,-6],[11,-2]),p(0x8d76b4,[10,6],[19,5],[23,13],[18,16]),
    diamond(23,-12,4,5,0xfee0e4),diamond(18,14,3,4,0xffd8d9),r(5,2,3,9,0x846098)
  ]),r(-3,-2,6,12,0x765b85)
];
const bug:FashionMark[]=[
  e(0,3,50,43,0x613b3a),e(0,3,46,39,0xb64d43),
  ...pair([e(13,1,22,31,0xe06d51),e(17,-5,7,8,0x503a35),e(17,12,8,8,0x503a35),r(21,-9,3,8,0xf5a477),r(19,18,3,3,0x8d4239)]),
  r(-2,-15,4,34,0x573b38),e(0,-13,20,8,0x493a38),r(-13,-17,2,6,0x7a4c43),r(11,-17,2,6,0x7a4c43)
];
const sun:FashionMark[]=[
  ...pair([
    p(0x8a5932,[0,2],[7,-8],[15,-20],[34,-30],[32,-18],[39,-25],[36,-10],[41,-13],[33,1],[26,8],[31,11],[20,18],[9,16]),
    p(0xe19e47,[3,2],[10,-8],[17,-18],[31,-27],[29,-16],[36,-21],[33,-9],[38,-10],[30,1],[23,7],[27,11],[19,15],[10,13]),
    p(0xffd77d,[7,1],[18,-17],[29,-24],[25,-13],[15,3],[12,8]),
    p(0xf6c166,[17,0],[34,-17],[30,-6],[23,3],[29,1],[21,9],[14,11]),
    p(0xffecb1,[18,-17],[28,-24],[23,-16]),star(29,-6,4,0xfff1c1)
  ]),diamond(0,0,6,10,0xd9943f),diamond(0,0,4,7,0xffe1a0)
];
const clover:FashionMark[]=[
  p(0x3b6544,[20,2],[20,12],[16,18],[17,20],[22,13],[23,3]),
  e(15,-4,13,10,0x355f3f),e(26,-4,13,10,0x355f3f),e(15,5,12,11,0x355f3f),e(26,5,12,11,0x355f3f),
  e(15,-4,10,8,0x82b967),e(26,-4,10,8,0x82b967),e(15,5,9,8,0x82b967),e(26,5,9,8,0x82b967),r(15,-6,3,3,0xcfdf9b),r(25,-6,3,3,0xcfdf9b),diamond(21,0,3,3,0xd8e8a9)
];
const lantern:FashionMark[]=[
  e(23,-13,12,10,0x725334),e(23,-13,8,6,0x233e38),r(16,-9,14,4,0x715038),
  p(0x735136,[15,-5],[31,-5],[33,5],[29,14],[17,14],[13,5]),
  p(0xe0a44f,[17,-3],[29,-3],[31,5],[27,12],[19,12],[15,5]),
  r(19,-2,9,13,0xffe3a0),r(20,0,4,7,0xfff4d4),r(16,0,2,10,0x92633e),r(29,0,2,10,0x92633e),
  r(16,13,14,3,0x795439),r(19,16,8,2,0xc09156)
];
const cloud:FashionMark[]=[
  e(-10,-3,19,13,0x57778c),e(1,-8,23,17,0x57778c),e(13,-3,19,13,0x57778c),
  e(-10,-4,16,11,0xbbd7dd),e(1,-9,20,14,0xd8e8e7),e(13,-4,16,11,0xc4dce0),
  r(-14,1,28,3,0xa1c4d2),diamond(-12,12,2,4,0x7bc3e3),diamond(0,16,2,5,0x75b9df),diamond(13,11,2,4,0x87cee7),
  r(-5,-12,9,2,0xf5f7ec)
];
const crystal:FashionMark[]=[
  ...[[-26,-6],[25,4],[0,-24]].flatMap(([x,y])=>[
    diamond(x!,y!,7,12,0x665b97),diamond(x!,y!,5,9,0x9c9adb),
    p(0xdde5ff,[x!,y!-9],[x!-5,y!],[x!,y!+4]),p(0x7281c6,[x!,y!+4],[x!+5,y!],[x!,y!+9]),star(x!+5,y!-8,3,0xd7dafa)
  ]),r(-28,11,5,1,0xa5b0e3),r(25,-14,5,1,0xa5b0e3)
];
const comet:FashionMark[]=[
  p(0x56518c,[-37,14],[-30,1],[-20,-4],[-26,-10],[-4,-8],[7,-4],[-3,6],[-19,14],[-30,20]),
  p(0xa584d9,[-32,13],[-25,2],[-14,-3],[-19,-7],[-3,-6],[1,0],[-6,4],[-21,13],[-29,15]),
  p(0xe0c8ef,[-27,10],[-16,2],[-5,-3],[-1,0],[-9,4],[-20,7]),
  star(7,-4,8,0x8061be),star(7,-4,6,0xf6cbed),star(7,-4,3,0xfff0cc),star(-27,-11,4,0xb5a3e9),star(-35,18,3,0xcebeee)
];
const galaxy:FashionMark[]=[
  e(0,0,57,24,0x514d86),e(0,-1,53,20,0x967dc8),e(0,-1,45,10,0x414873),
  p(0xb9a3eb,[-25,-1],[-18,-5],[-8,-7],[8,-7],[18,-4],[25,1],[19,4],[10,5],[-8,5],[-21,2],[-12,1],[10,2],[18,0],[11,-2],[-8,-3],[-18,-1]),
  star(-23,-2,6,0xffdb92),star(21,3,5,0xffe6ac),star(1,-12,5,0xf0d5f6),
  diamond(-9,5,3,3,0xcfe7f2),diamond(12,-7,3,3,0xe8c3f7),r(-3,-1,2,2,0xfff5d3),r(8,2,2,2,0xfff5d3)
];
export const GACHA_FASHION_ART:Readonly<Record<GachaFashionId,readonly FashionMark[]>>={
  'farm-fashion-straw-hat':straw,'farm-fashion-leaf-cap':leaf,'farm-fashion-berry-beret':berry,
  'farm-fashion-flower-crown':flower,'farm-fashion-mushroom-cap':mushroom,'farm-fashion-moon-clip':moon,
  'farm-fashion-fox-ears':fox,'farm-fashion-frost-crown':frost,'farm-fashion-woven-basket':basket,
  'farm-fashion-blue-scarf':scarf,'farm-fashion-sprout-pack':sprout,'farm-fashion-butterfly-cape':butterfly,
  'farm-fashion-ladybug-shell':bug,'farm-fashion-sun-wings':sun,'farm-fashion-clover-charm':clover,
  'farm-fashion-tiny-lantern':lantern,'farm-fashion-rain-cloud':cloud,'farm-fashion-crystal-orbit':crystal,
  'farm-fashion-comet-trail':comet,'farm-fashion-galaxy-halo':galaxy
};
