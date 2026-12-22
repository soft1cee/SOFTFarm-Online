export const TILE_W = 64;
export const TILE_H = 32;
export interface Point { x: number; y: number }
export function tileToWorld(col: number, row: number): Point {
  return { x: (col - row) * TILE_W / 2, y: (col + row) * TILE_H / 2 };
}
export function worldToTile(x: number, y: number): Point {
  return { x: Math.floor(x / TILE_W + y / TILE_H), y: Math.floor(y / TILE_H - x / TILE_W) };
}
