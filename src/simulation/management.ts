import { HOES, SEEDS, type FarmingState, type Inventory, type HoeId, type SeedVariant } from './farming';
export type AnimalKind = 'chicken' | 'cow';
export interface Animal { id: number; kind: AnimalKind; fedAt: number | null; happy: boolean }
export interface Order { item: 'bread'; startedAt: number; durationMs: number }
export class FarmManagement {
  gold = 250;
  level = 1;
  exp = 0;
  readonly animals: Animal[] = [];
  readonly queue: Order[] = [];
  message = 'ซื้อสัตว์หรือเริ่มผลิตขนมปัง';
  buyAnimal(kind: AnimalKind, _inventory: Inventory, now: number): boolean {
    const price = kind === 'chicken' ? 100 : 180;
    if (this.animals.filter(a=>a.kind===kind).length >= (kind==='chicken'?4:2)) { this.message='คอกชนิดนี้เต็มแล้ว'; return false; }
    if (this.gold < price) { this.message='เหรียญไม่พอ'; return false; }
    this.gold -= price; this.animals.push({ id: now + this.animals.length, kind, fedAt: null, happy: true }); this.message=`ซื้อ${kind==='chicken'?'ไก่':'วัว'}แล้ว`; return true;
  }
  feed(inventory: Inventory): void {
    const animal=this.animals.find(a=>a.fedAt===null); if(!animal){this.message='ไม่มีสัตว์ที่หิว';return;}
    if((inventory.seeds['turnip-lv1']??0)<1){this.message='ต้องมีเมล็ดหัวผักกาด Lv.1 เป็นอาหาร';return;} inventory.seeds['turnip-lv1']!--; animal.fedAt=Date.now();animal.happy=true;this.message='ให้อาหารสัตว์แล้ว';
  }
  collect(now:number, inventory:Inventory):void {
    const animal=this.animals.find(a=>a.fedAt!==null&&now-a.fedAt>=30_000);if(!animal){this.message='ยังไม่มีผลผลิตพร้อมเก็บ';return;}
    animal.fedAt=null;inventory.harvest['animal-product']=(inventory.harvest['animal-product']??0)+1;this.message=`เก็บผลผลิตจาก${animal.kind==='chicken'?'ไก่':'วัว'}แล้ว +1`;
  }
  startBread(inventory:Inventory):void {
    if((inventory.harvest['turnip-lv1']??0)<2){this.message='ขนมปังใช้หัวผักกาด Lv.1 2 ชิ้น';return;} if(this.queue.length>=3){this.message='คิวผลิตเต็มแล้ว';return;}
    inventory.harvest['turnip-lv1']!--;inventory.harvest['turnip-lv1']!--;this.queue.push({item:'bread',startedAt:Date.now(),durationMs:45_000});this.message='เริ่มผลิตขนมปัง · 45 วินาที';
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
  sellProducts(inventory:Inventory,productId?:string,liveSeeds:SeedVariant[]=SEEDS):number {
    let count=0,value=0;for(const seed of liveSeeds){if(productId&&seed.id!==productId)continue;const quantity=inventory.harvest[seed.id]??0;if(quantity){count+=quantity;value+=quantity*seed.sellPrice;inventory.harvest[seed.id]=0;}}
    if(!count){this.message='ไม่มีผลผลิตพืชให้ขาย';return 0;}this.gold+=value;this.exp+=count*3;while(this.exp>=this.level*50){this.exp-=this.level*50;this.level++;}this.message=`ขายผลผลิต ${count} ชิ้น ได้ ${value} เหรียญ`;return count;
  }
}
