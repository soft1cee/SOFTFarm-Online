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
  buyAnimal(kind: AnimalKind, inventory: { seeds: number; turnips: number }, now: number): boolean {
    const price = kind === 'chicken' ? 100 : 180;
    if (this.animals.filter(a=>a.kind===kind).length >= (kind==='chicken'?4:2)) { this.message='คอกชนิดนี้เต็มแล้ว'; return false; }
    if (this.gold < price) { this.message='เหรียญไม่พอ'; return false; }
    this.gold -= price; this.animals.push({ id: now + this.animals.length, kind, fedAt: null, happy: true }); this.message=`ซื้อ${kind==='chicken'?'ไก่':'วัว'}แล้ว`; return true;
  }
  feed(inventory: { seeds: number }): void {
    const animal=this.animals.find(a=>a.fedAt===null); if(!animal){this.message='ไม่มีสัตว์ที่หิว';return;}
    if(inventory.seeds<1){this.message='ต้องมีเมล็ด 1 หน่วยเป็นอาหารทดลอง';return;} inventory.seeds--; animal.fedAt=Date.now();animal.happy=true;this.message='ให้อาหารสัตว์แล้ว';
  }
  collect(now:number, inventory:{turnips:number}):void {
    const animal=this.animals.find(a=>a.fedAt!==null&&now-a.fedAt>=30_000);if(!animal){this.message='ยังไม่มีผลผลิตพร้อมเก็บ';return;}
    animal.fedAt=null;inventory.turnips+=1;this.message=`เก็บผลผลิตจาก${animal.kind==='chicken'?'ไก่':'วัว'}แล้ว +1`;
  }
  startBread(inventory:{turnips:number}):void {
    if(inventory.turnips<2){this.message='ขนมปังใช้หัวผักกาดทดลอง 2 ชิ้น';return;} if(this.queue.length>=3){this.message='คิวผลิตเต็มแล้ว';return;}
    inventory.turnips-=2;this.queue.push({item:'bread',startedAt:Date.now(),durationMs:45_000});this.message='เริ่มผลิตขนมปัง · 45 วินาที';
  }
  collectBread(now:number):number { let count=0;for(let i=this.queue.length-1;i>=0;i--)if(now-this.queue[i]!.startedAt>=this.queue[i]!.durationMs){this.queue.splice(i,1);count++;}if(count){this.gold+=count*35;this.exp+=10*count;while(this.exp>=this.level*50){this.exp-=this.level*50;this.level++;}this.message=`รับขนมปังแล้ว +${count*35} เหรียญ · +${count*10} EXP`;}return count; }
  sellTurnips(inventory:{turnips:number}):number {const count=inventory.turnips;if(!count){this.message='ไม่มีหัวผักกาดให้ขาย';return 0;}inventory.turnips=0;this.gold+=count*12;this.exp+=count*3;while(this.exp>=this.level*50){this.exp-=this.level*50;this.level++;}this.message=`ขายหัวผักกาด ${count} ชิ้น ได้ ${count*12} เหรียญ`;return count;}
}
