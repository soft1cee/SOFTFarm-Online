import type { FarmSnapshot } from './farmRepository';

// Older saves predate animals, production and player position.
// Preserve existing progress and only supply missing fields.
export function normalizeFarmSnapshot(value: FarmSnapshot, spawn: {x:number;y:number}): FarmSnapshot {
  if (!value || value.version!==1 || !Number.isFinite(value.gold) ||
      !Number.isFinite(value.level) || !Number.isFinite(value.exp) ||
      !Number.isInteger(value.seeds) || !Number.isInteger(value.turnips) ||
      !Array.isArray(value.plots)) throw new Error('ข้อมูลฟาร์มเดิมไม่สมบูรณ์');
  return {
    ...value,
    player: value.player && Number.isFinite(value.player.x) && Number.isFinite(value.player.y)
      ? value.player : {...spawn},
    animals: Array.isArray(value.animals) ? value.animals : [],
    queue: Array.isArray(value.queue) ? value.queue : [],
  };
}
