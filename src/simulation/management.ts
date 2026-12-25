import { HOES, SEEDS, type FarmingState, type Inventory, type HoeId, type SeedVariant } from './farming';
export type AnimalKind = 'chicken' | 'pig' | 'cow';
export const ANIMAL_ZONE_HOUSE_LEVEL: Record<AnimalKind, number> = { chicken: 2, pig: 2, cow: 3 };
export const ANIMAL_ZONE_PRICES: Record<AnimalKind, number> = { chicken: 5000, pig: 20000, cow: 50000 };
export interface AnimalSetting { price:number; productionMinutes:number; sellPrice:number; feedCropCost:number }
export type AnimalSettings = Record<AnimalKind,AnimalSetting>;
export const DEFAULT_ANIMAL_SETTINGS:AnimalSettings={chicken:{price:100,productionMinutes:0.5,sellPrice:25,feedCropCost:5},pig:{price:300,productionMinutes:0.5,sellPrice:80,feedCropCost:5},cow:{price:180,productionMinutes:0.5,sellPrice:45,feedCropCost:5}};
export interface Animal { id: number; kind: AnimalKind; fedAt: number | null; happy: boolean }
export interface Order { item: 'bread' | 'chicken-feed' | 'pig-feed' | 'cow-feed'; startedAt: number; durationMs: number }
export class FarmManagement {
  gold = 250;
  level = 1;
  exp = 0;
  readonly animals: Animal[] = [];
  readonly queue: Order[] = [];
  animalZonesUnlocked:Record<AnimalKind,boolean>={chicken:false,pig:false,cow:false};
  get animalZoneUnlocked():boolean{return this.animalZonesUnlocked.chicken||this.animalZonesUnlocked.pig||this.animalZonesUnlocked.cow;}
  animalSettings:AnimalSettings=structuredClone(DEFAULT_ANIMAL_SETTINGS);
  message = 'ซื้อสัตว์หรือเริ่มผลิตขนมปัง';
  unlockAnimalZone(kind:AnimalKind, houseLevel:number):boolean{
    if(this.animalZonesUnlocked[kind])return true;
    const requiredLevel=ANIMAL_ZONE_HOUSE_LEVEL[kind];
    if(houseLevel<requiredLevel){this.message='ต้องอัปเกรดบ้านเป็นขั้น '+requiredLevel+' ก่อนปลดล็อกคอก';return false;}
    const price=ANIMAL_ZONE_PRICES[kind];
    if(this.gold<price){this.message=`ต้องมี ${price.toLocaleString('en-US')} เหรียญเพื่อปลดล็อกโซนนี้`;return false;}this.gold-=price;this.animalZonesUnlocked[kind]=true;this.message=`ปลดล็อกเล้า${kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว'}แล้ว`;return true;}
  makeFeed(inventory:Inventory,kind:AnimalKind):boolean{const crop=kind==='chicken'?'potato':kind==='pig'?'carrot':'turnip';const cost=this.animalSettings[kind].feedCropCost;if((inventory.harvest[crop]??0)<cost){this.message=`อาหารสัตว์ใช้ผลผลิต${crop} จำนวน ${cost} ชิ้น`;return false;}inventory.harvest[crop]-=cost;const feed=`${kind}-feed`;inventory.harvest[feed]=(inventory.harvest[feed]??0)+1;this.message=`ผลิตอาหาร${kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว'} 1 ถุงแล้ว`;return true;}
  buyAnimal(kind: AnimalKind, _inventory: Inventory, now: number,priceFor:(price:number)=>number=price=>price): boolean {
    if(!this.animalZonesUnlocked[kind]){this.message='ปลดล็อกเล้าของสัตว์ชนิดนี้ก่อน';return false;}
    const price = priceFor(this.animalSettings[kind].price);
    if (this.animals.filter(a=>a.kind===kind).length >= (kind==='chicken'?4:2)) { this.message='คอกชนิดนี้เต็มแล้ว'; return false; }
    if (this.gold < price) { this.message='เหรียญไม่พอ'; return false; }
    this.gold -= price; this.animals.push({ id: now + this.animals.length, kind, fedAt: null, happy: true }); this.message=`ซื้อ${kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว'}แล้ว`; return true;
  }
  feed(inventory: Inventory): void {
    const hungry=this.animals.filter(a=>a.fedAt===null);if(!hungry.length){this.message='ไม่มีสัตว์ที่หิว';return;}
    const animal=hungry.find(a=>(inventory.harvest[`${a.kind}-feed`]??0)>0);if(!animal){this.message='ต้องผลิตอาหารให้ตรงชนิดสัตว์จากเมนูโรงงานก่อน';return;}
    const feed=`${animal.kind}-feed`;inventory.harvest[feed]!--;animal.fedAt=Date.now();animal.happy=true;this.message=`ให้อาหาร${animal.kind==='chicken'?'ไก่':animal.kind==='pig'?'หมู':'วัว'}แล้ว`;
  }
  feedAnimal(inventory:Inventory,animalId:number,kind:AnimalKind,now=Date.now()):boolean {
    const animal=this.animals.find(item=>item.id===animalId);
    if(!animal||animal.kind!==kind){this.message='เลือกอาหารให้ตรงกับสัตว์';return false;}
    if(animal.fedAt!==null){this.message='สัตว์ตัวนี้ได้รับอาหารแล้ว';return false;}
    const feed=`${kind}-feed`;
    if((inventory.harvest[feed]??0)<1){this.message=`อาหาร${kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว'}หมด · ผลิตเพิ่มที่โรงงาน`;return false;}
    inventory.harvest[feed]!--;animal.fedAt=now;animal.happy=true;
    this.message=`ให้อาหาร${kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว'}แล้ว`;return true;
  }
  animalReady(animal:Animal,now:number):boolean{return animal.fedAt!==null&&now-animal.fedAt>=this.animalSettings[animal.kind].productionMinutes*60_000;}
  collectAnimal(animalId:number,now:number,inventory:Inventory):boolean {
    const animal=this.animals.find(item=>item.id===animalId);
    if(!animal||!this.animalReady(animal,now)){this.message='สัตว์ตัวนี้ยังผลิตไม่เสร็จ';return false;}
    animal.fedAt=null;const product=animal.kind==='chicken'?'egg':animal.kind==='pig'?'bacon':'milk';
    inventory.harvest[product]=(inventory.harvest[product]??0)+1;
    this.message=`เก็บ${animal.kind==='chicken'?'ไข่':animal.kind==='pig'?'เบคอน':'นมวัว'} +1`;return true;
  }
  collect(now:number, inventory:Inventory):void {
    const animal=this.animals.find(a=>a.fedAt!==null&&now-a.fedAt>=this.animalSettings[a.kind].productionMinutes*60_000);if(!animal){this.message='ยังไม่มีผลผลิตพร้อมเก็บ';return;}
    animal.fedAt=null;const product=animal.kind==='chicken'?'egg':animal.kind==='pig'?'bacon':'milk';inventory.harvest[product]=(inventory.harvest[product]??0)+1;this.message=`เก็บ${animal.kind==='chicken'?'ไข่':animal.kind==='pig'?'เบคอน':'นมวัว'} +1`;
  }
  startBread(inventory:Inventory):void {
    if((inventory.harvest['turnip']??0)<2){this.message='ขนมปังใช้หัวผักกาด 2 ชิ้น';return;} if(this.queue.length>=3){this.message='คิวผลิตเต็มแล้ว';return;}
    inventory.harvest['turnip']!--;inventory.harvest['turnip']!--;this.queue.push({item:'bread',startedAt:Date.now(),durationMs:45_000});this.message='เริ่มผลิตขนมปัง · 45 วินาที';
  }
  collectBread(now:number):number { let count=0;for(let i=this.queue.length-1;i>=0;i--)if(now-this.queue[i]!.startedAt>=this.queue[i]!.durationMs){this.queue.splice(i,1);count++;}if(count){this.gold+=count*35;this.exp+=10*count;while(this.exp>=this.level*50){this.exp-=this.level*50;this.level++;}this.message=`รับขนมปังแล้ว +${count*35} เหรียญ · +${count*10} EXP`;}return count; }
  buySeed(inventory:Inventory, seed:SeedVariant):boolean {
    if(this.gold<seed.seedPrice){this.message='เหรียญไม่พอซื้อเมล็ด';return false;}
    this.gold-=seed.seedPrice;inventory.seeds[seed.id]=(inventory.seeds[seed.id]??0)+1;this.message=`ซื้อเมล็ด ${seed.id} แล้ว`;return true;
  }
  buyHoe(farm:FarmingState, hoeId:HoeId, price=HOES[hoeId].price):boolean {
    const hoe=HOES[hoeId];
    if(farm.hoeInventory.includes(hoeId)){
      if(farm.hoeCharges[hoeId]<1){if(this.gold<price){this.message='เหรียญไม่พอซื้อจอบใหม่';return false;}this.gold-=price;farm.hoeCharges[hoeId]=hoe.capacity;}
      farm.equipHoe(hoeId);this.message=farm.hoeUses===hoe.capacity?`เลือก${hoe.name} · พร้อมใช้ ${hoe.capacity} ครั้ง`:`เลือก${hoe.name} · เหลือ ${farm.hoeUses} ครั้ง`;return true;
    }
    if(this.gold<price){this.message='เหรียญไม่พอซื้อจอบ';return false;}
    this.gold-=price;farm.hoeInventory.push(hoeId);farm.hoeCharges[hoeId]=hoe.capacity;farm.equipHoe(hoeId);this.message=`ซื้อ${hoe.name}แล้ว · ${hoe.capacity} ครั้ง`;return true;
  }
  sellProducts(inventory:Inventory,productId?:string,liveSeeds:SeedVariant[]=SEEDS,requested?:number):number {
    if(requested!==undefined&&(!productId||!Number.isSafeInteger(requested)||requested<1||requested>(inventory.harvest[productId]??0)))return 0;
    let count=0,value=0;const crops=[...new Set(liveSeeds.map(seed=>seed.cropId))];for(const cropId of crops){if(productId&&cropId!==productId)continue;const quantity=requested??(inventory.harvest[cropId]??0);if(quantity){const price=liveSeeds.find(seed=>seed.cropId===cropId&&seed.level===1)?.sellPrice??0;count+=quantity;value+=quantity*price;inventory.harvest[cropId]=(inventory.harvest[cropId]??0)-quantity;}}
    if(!count){this.message='ไม่มีผลผลิตพืชให้ขาย';return 0;}this.gold+=value;this.exp+=count*3;while(this.exp>=this.level*50){this.exp-=this.level*50;this.level++;}this.message=`ขายผลผลิต ${count} ชิ้น ได้ ${value} เหรียญ`;return count;
  }
}
