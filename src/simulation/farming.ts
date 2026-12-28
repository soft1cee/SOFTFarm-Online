import { growthClock, raining } from './rain';
export type Tool = 'hoe' | 'seed' | 'water' | 'harvest' | 'feed' | 'steal' | 'fish';
export type CropStage = 'seed' | 'sprout' | 'growing' | 'ready';
export type CropId = 'turnip' | 'carrot' | 'potato' | 'tomato' | 'pumpkin';
export type HoeId = 'stone' | 'iron' | 'diamond';
export interface CropDefinition { id: CropId; name: string; baseGrowthMs: number; baseSeedPrice: number; baseSellPrice: number }
export interface SeedVariant { id: string; cropId: CropId; level: number; growthMs: number; harvestQuantity: number; seedPrice: number; sellPrice: number }
export interface CropRuntimeConfig { seedPrice: number; sellPrice: number; growthMinutes: number; yieldMultiplier: number }
export type CropRuntimeCatalog = Record<CropId, CropRuntimeConfig>;
export interface CropLevelConfig { seedPrice: number; sellPrice: number; growthMinutes: number; yieldMultiplier: number }
export type CropLevelCatalog = Record<string, CropLevelConfig>;
export interface Plot { col: number; row: number; tilled: boolean; wateredAt: number | null; plantedAt: number | null; cropId: CropId | null; cropLevel: number | null; plantedBy?:string; tilledBy?:string; growthRate?:number }
export function ownsTilledPlot(
  plot: Pick<Plot,'tilled'|'tilledBy'>,playerId:string|undefined,isHomeFarm:boolean,
):boolean {
  if(!plot.tilled)return false;
  // Older saves lack a tiller ID. Their plots belong to the farm owner.
  return plot.tilledBy ? plot.tilledBy===playerId : isHomeFarm;
}

export interface Inventory { seeds: Record<string, number>; harvest: Record<string, number> }
export const CROPS: CropDefinition[] = [
  { id: 'potato', name: 'มันฝรั่ง', baseGrowthMs: 180_000, baseSeedPrice: 28, baseSellPrice: 48 },
  { id: 'carrot', name: 'แครอท', baseGrowthMs: 120_000, baseSeedPrice: 18, baseSellPrice: 30 },
  { id: 'turnip', name: 'หัวผักกาด', baseGrowthMs: 90_000, baseSeedPrice: 10, baseSellPrice: 18 },
  { id: 'tomato', name: 'มะเขือเทศ', baseGrowthMs: 240_000, baseSeedPrice: 42, baseSellPrice: 72 },
  { id: 'pumpkin', name: 'ฟักทอง', baseGrowthMs: 360_000, baseSeedPrice: 65, baseSellPrice: 110 },
];
export const SEEDS: SeedVariant[] = CROPS.flatMap(crop => [1,2,3,4,5].map(level => ({
  id: `${crop.id}-lv${level}`, cropId: crop.id, level,
  growthMs: Math.round(crop.baseGrowthMs * (1 - (level - 1) * .12)),
  harvestQuantity: level + 1,
  seedPrice: crop.baseSeedPrice * level * level,
  sellPrice: crop.baseSellPrice * level,
})));
export const DEFAULT_CROP_CATALOG: CropRuntimeCatalog = Object.fromEntries(CROPS.map(crop => [crop.id, {
  seedPrice: crop.baseSeedPrice, sellPrice: crop.baseSellPrice, growthMinutes: crop.baseGrowthMs / 60_000, yieldMultiplier: 1,
}])) as CropRuntimeCatalog;
export const HOES: Record<HoeId, { name: string; capacity: number; price: number }> = {
  stone: { name: 'จอบหิน', capacity: 25, price: 0 },
  iron: { name: 'จอบเหล็ก', capacity: 100, price: 350 },
  diamond: { name: 'จอบเพชร', capacity: 500, price: 1500 },
};
export const seedVariant = (cropId: CropId, level: number, catalog: CropRuntimeCatalog = DEFAULT_CROP_CATALOG, levels: CropLevelCatalog = {}): SeedVariant => {
  const crop = CROPS.find(item => item.id === cropId)!;
  const config = catalog[cropId] ?? DEFAULT_CROP_CATALOG[cropId];
  const levelConfig=levels[`${cropId}-lv${level}`];
  return { id: `${cropId}-lv${level}`, cropId, level,
    growthMs: Math.round((levelConfig?.growthMinutes ?? config.growthMinutes * (1 - (level - 1) * .12)) * 60_000),
    harvestQuantity: Math.max(1, Math.round(levelConfig?.yieldMultiplier ?? (level + 1) * config.yieldMultiplier)),
    seedPrice: Math.max(0, Math.round(levelConfig?.seedPrice ?? config.seedPrice * level * level)),
    sellPrice: Math.max(0, Math.round(levelConfig?.sellPrice ?? config.sellPrice * level)),
  };
};
export const cropName = (cropId: CropId): string => CROPS.find(c => c.id === cropId)!.name;

// Crops watered before the tier update retain their saved rate.
export function growthRate(plot: Plot): number {
  return plot.growthRate === 1.3 || plot.growthRate === 1.25 || plot.growthRate === 1.2 ? plot.growthRate : 1;
}

export const plotCapacity=(houseLevel:number):number=>18+6*(Math.min(4,Math.max(1,Math.trunc(houseLevel)||1))-1);
export interface PlotQuota {limit:number;otherTilled:number;otherPlanted:number;serverNow?:number}

export class FarmingState {
  readonly plots = new Map<string, Plot>();
  readonly inventory: Inventory = { seeds: { 'potato-lv1': 6 }, harvest: {} };
  activeTool: Tool = 'hoe';
  selectedSeedId = 'potato-lv1';
  hoeId: HoeId = 'stone';
  hoeUses = HOES.stone.capacity;
  hoeInventory: HoeId[] = ['stone'];
  hoeCharges: Record<HoeId, number> = { stone: HOES.stone.capacity, iron: 0, diamond: 0 };
  message = 'เลือกจอบ แล้วกด Space บนช่องดิน';
  catalog: CropRuntimeCatalog = structuredClone(DEFAULT_CROP_CATALOG);
  levelCatalog: CropLevelCatalog = {};
  plotLimit=18;
  otherTilled=0;
  otherPlanted=0;
  ownedUsage(ownerId?:string,mapOwnerId=ownerId):{tilled:number;planted:number}{
    let tilled=0,planted=0;
    for(const plot of this.plots.values()){
      if(plot.tilled&&(plot.tilledBy??mapOwnerId)===ownerId)tilled++;
      if(plot.plantedAt!==null&&(plot.plantedBy??mapOwnerId)===ownerId)planted++;
    }
    return {tilled,planted};
  }
  totalUsage(ownerId?:string,mapOwnerId=ownerId):{tilled:number;planted:number}{
    const local=this.ownedUsage(ownerId,mapOwnerId);
    return {tilled:local.tilled+this.otherTilled,planted:local.planted+this.otherPlanted};
  }
  seedVariant(cropId: CropId, level: number): SeedVariant { return seedVariant(cropId, level, this.catalog, this.levelCatalog); }
  seedVariants(cropId?: CropId): SeedVariant[] { return CROPS.filter(crop => !cropId || crop.id === cropId).flatMap(crop => [1,2,3,4,5].map(level => this.seedVariant(crop.id, level))); }
  private key(col: number, row: number): string { return `${col},${row}`; }
  get(col: number, row: number): Plot | undefined { return this.plots.get(this.key(col, row)); }
  seedCount(id: string): number { return this.inventory.seeds[id] ?? 0; }
  productCount(id: string): number { return this.inventory.harvest[id] ?? 0; }
  equipHoe(id: HoeId): boolean {
    if (!this.hoeInventory.includes(id)) return false;
    this.hoeId = id; this.hoeUses = this.hoeCharges[id]; this.activeTool = 'hoe'; return true;
  }
  stage(plot: Plot, now: number): CropStage | null {
    if (plot.plantedAt === null || plot.wateredAt === null || !plot.cropId || !plot.cropLevel) return plot.plantedAt === null ? null : 'seed';
    const elapsed = growthClock(now) - growthClock(plot.wateredAt), duration = this.seedVariant(plot.cropId, plot.cropLevel).growthMs/growthRate(plot);
    if (elapsed >= duration) return 'ready';
    if (elapsed >= duration * .55) return 'growing';
    if (elapsed >= duration * .2) return 'sprout';
    return 'seed';
  }
  use(col: number, row: number, now: number, ownerId?: string): boolean {
    if(this.activeTool==='steal'||this.activeTool==='feed')return false;
    const key = this.key(col, row); let plot = this.plots.get(key);
    if (this.activeTool === 'hoe') {
      if (plot?.tilled) { this.message = 'ช่องนี้พรวนแล้ว'; return false; }
      if (this.hoeUses < 1) { this.message = `${HOES[this.hoeId].name}หมดจำนวนครั้งใช้แล้ว`; return false; }
      if(this.totalUsage(ownerId).tilled>=this.plotLimit){
        this.message='พรวนดินได้สูงสุด '+this.plotLimit+' ช่องรวมทุกฟาร์ม กรุณาเก็บเกี่ยวเพื่อคืนพื้นที่';
        return false;
      }
      this.hoeUses--; plot = { col, row, tilled: true, tilledBy: ownerId, wateredAt: null, plantedAt: null, cropId: null, cropLevel: null };
      this.hoeCharges[this.hoeId] = this.hoeUses;
      this.plots.set(key, plot); this.message = `พรวนดินแล้ว · ${this.hoeUses}/${HOES[this.hoeId].capacity} ครั้ง`; return true;
    }
    if (!plot?.tilled) { this.message = 'ใช้จอบพรวนดินก่อน'; return false; }
    if (this.activeTool === 'seed') {
      if (plot.plantedAt !== null) { this.message = 'ช่องนี้มีพืชอยู่แล้ว'; return false; }
      if (this.totalUsage(ownerId).planted >= this.plotLimit) {
        this.message = 'ปลูกได้สูงสุด '+this.plotLimit+' ต้นรวมทุกฟาร์ม';
        return false;
      }
      if (!this.seedCount(this.selectedSeedId)) { this.message = 'เมล็ดชนิดนี้หมดแล้ว · ซื้อเพิ่มในร้านค้า'; return false; }
      const seed = this.seedVariants().find(s => s.id === this.selectedSeedId)!;
      this.inventory.seeds[seed.id]!--;
      plot.plantedBy = ownerId;
      plot.plantedAt = now; plot.wateredAt = raining(now) ? now : null; plot.cropId = seed.cropId; plot.cropLevel = seed.level;
      this.message = raining(now) ? `ปลูก${cropName(seed.cropId)} Lv.${seed.level} แล้ว · ฝนช่วยรดน้ำ เริ่มเติบโตทันที` : `ปลูก${cropName(seed.cropId)} Lv.${seed.level} แล้ว · รดน้ำหนึ่งครั้งเพื่อเริ่มนับเวลา`; return true;
    }
    if (this.activeTool === 'water') {
      if (plot.plantedAt === null) { this.message = 'ปลูกเมล็ดก่อนรดน้ำ'; return false; }
      if (plot.wateredAt !== null) { this.message = 'รดน้ำแล้ว · รอเวลาเติบโต'; return false; }
      plot.wateredAt = now; this.message = 'รดน้ำแล้ว · เริ่มนับเวลาถอยหลัง'; return true;
    }
    return this.harvestPlot(col,row,now);
  }
  // Explicit harvest action so already accepted clicks do not depend on a
  // later tool selection. The caller handles remote ownership/room rules.
  harvestPlot(col:number,row:number,now:number):boolean {
    const key=this.key(col,row),plot=this.plots.get(key);
    if(!plot?.tilled||this.stage(plot, now) !== 'ready' || !plot.cropId || !plot.cropLevel) { this.message = 'พืชยังไม่พร้อมเก็บเกี่ยว'; return false; }
    const seed = this.seedVariant(plot.cropId, plot.cropLevel), productId = plot.cropId;
    this.inventory.harvest[productId] = this.productCount(productId) + seed.harvestQuantity;
    this.plots.delete(key);
    this.message = `เก็บเกี่ยว${cropName(seed.cropId)} Lv.${seed.level} +${seed.harvestQuantity}`;
    return true;
  }
}
