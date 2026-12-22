export interface Position { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }
export function move(position: Position, input: Position, speed: number, dt: number, blockers: Rect[]): Position {
  const length = Math.hypot(input.x, input.y);
  if (!length) return position;
  const dx = input.x / length * speed * dt, dy = input.y / length * speed * dt;
  const collides = (x: number, y: number): boolean => blockers.some(r => x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height);
  let x = position.x, y = position.y;
  if (!collides(x + dx, y)) x += dx;
  if (!collides(x, y + dy)) y += dy;
  return { x, y };
}
