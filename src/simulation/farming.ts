export type Tool = 'hoe' | 'seed' | 'water' | 'harvest';
export type CropStage = 'seed' | 'sprout' | 'growing' | 'ready';
export interface CropDefinition { id: string; name: string; seedItemId: string; harvestItemId: string; growthMs: number; harvestQuantity: number }
export interface Plot { col: number; row: number; tilled: boolean; wateredAt: number | null; plantedAt: number | null; cropId: string | null }
export interface Inventory { seeds: number; turnips: number }
export const TURNIP: CropDefinition = { id: 'turnip', name: 'หัวผักกาด', seedItemId: 'turnip-seed', harvestItemId: 'turnip', growthMs: 90_000, harvestQuantity: 2 };
export class FarmingState {
  readonly plots = new Map<string, Plot>();
  readonly inventory: Inventory = { seeds: 6, turnips: 0 };
  activeTool: Tool = 'hoe';
  message = 'เลือกจอบ แล้วกด Space บนช่องดิน';
  private key(col: number, row: number): string { return `${col},${row}`; }
  get(col: number, row: number): Plot | undefined { return this.plots.get(this.key(col, row)); }
  stage(plot: Plot, now: number): CropStage | null {
    if (plot.plantedAt === null) return null;
    const elapsed = now - plot.plantedAt;
    if (elapsed >= TURNIP.growthMs) return 'ready';
    if (elapsed >= TURNIP.growthMs * .55) return 'growing';
    if (elapsed >= TURNIP.growthMs * .2) return 'sprout';
    return 'seed';
  }
  use(col: number, row: number, now: number): void {
    const key = this.key(col, row); let plot = this.plots.get(key);
    if (this.activeTool === 'hoe') {
      if (plot?.tilled) { this.message = 'ช่องนี้พรวนแล้ว · เลือกเมล็ดเพื่อปลูก'; return; }
      plot = { col, row, tilled: true, wateredAt: null, plantedAt: null, cropId: null }; this.plots.set(key, plot); this.message = 'พรวนดินแล้ว · เลือกเมล็ดเพื่อปลูก'; return;
    }
    if (!plot?.tilled) { this.message = 'ใช้จอบพรวนดินก่อนนะ'; return; }
    if (this.activeTool === 'seed') {
      if (plot.plantedAt !== null) { this.message = 'ช่องนี้มีเมล็ดอยู่แล้ว'; return; }
      if (!this.inventory.seeds) { this.message = 'เมล็ดหมดแล้ว'; return; }
      this.inventory.seeds--; plot.plantedAt = now; plot.cropId = TURNIP.id; this.message = 'ปลูกหัวผักกาดแล้ว · ใช้บัวรดน้ำ'; return;
    }
    if (this.activeTool === 'water') {
      if (plot.plantedAt === null) { this.message = 'ปลูกเมล็ดก่อนรดน้ำ'; return; }
      plot.wateredAt = now; plot.plantedAt = Math.max(0, plot.plantedAt - 30_000); this.message = 'รดน้ำแล้ว · เวลาเติบโตลดลง 30 วินาที'; return;
    }
    if (this.stage(plot, now) !== 'ready') { this.message = 'ยังไม่พร้อมเก็บเกี่ยว · ทดลองคลิกขวาที่แปลงเพื่อเร่งเวลาในต้นแบบ'; return; }
    this.inventory.turnips += TURNIP.harvestQuantity; plot.plantedAt = null; plot.wateredAt = null; plot.cropId = null; this.message = `เก็บเกี่ยวแล้ว +${TURNIP.harvestQuantity} หัวผักกาด`;
  }
}
