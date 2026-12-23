export interface Position { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }
export function move(position: Position, input: Position, speed: number, dt: number, blockers: Rect[]): Position {
  const length = Math.hypot(input.x, input.y);
  if (!length) return position;
  const dx = input.x / length * speed * dt, dy = input.y / length * speed * dt;
  const overlaps = (value: number, start: number, end: number): boolean => value > start && value < end;
  const crosses = (start: number, end: number, low: number, high: number): boolean => Math.min(start, end) < high && Math.max(start, end) > low;
  let x = position.x, y = position.y;
  const blockedOnX = (nextX: number): boolean => blockers.some(r =>
    overlaps(y, r.y, r.y + r.height)
    && !overlaps(x, r.x, r.x + r.width)
    && crosses(x, nextX, r.x, r.x + r.width));
  const blockedOnY = (nextY: number): boolean => blockers.some(r =>
    overlaps(x, r.x, r.x + r.width)
    && !overlaps(y, r.y, r.y + r.height)
    && crosses(y, nextY, r.y, r.y + r.height));
  if (!blockedOnX(x + dx)) x += dx;
  if (!blockedOnY(y + dy)) y += dy;
  return { x, y };
}
