export const TILE_SIZE = 32;
export const MAP_COLUMNS = 80;
export const MAP_ROWS = 45;
export const MAP_WIDTH = MAP_COLUMNS * TILE_SIZE;
export const MAP_HEIGHT = MAP_ROWS * TILE_SIZE;
// Visual-only northern meadow. Saved positions, plot addresses and movement bounds remain unchanged.
export const MAP_NORTH_DECOR = 224;
export const MAP_VISUAL_TOP = -MAP_NORTH_DECOR;
export const MAP_VISUAL_HEIGHT = MAP_HEIGHT + MAP_NORTH_DECOR;

export interface Point { x: number; y: number }

export function tileToWorld(col: number, row: number): Point {
  return { x: col * TILE_SIZE + TILE_SIZE / 2, y: row * TILE_SIZE + TILE_SIZE / 2 };
}

export function worldToTile(x: number, y: number): Point {
  return { x: Math.floor(x / TILE_SIZE), y: Math.floor(y / TILE_SIZE) };
}
