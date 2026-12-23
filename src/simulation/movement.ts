export interface Position { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }
export function move(position: Position, input: Position, speed: number, dt: number, blockers: Rect[]): Position {
  const length = Math.hypot(input.x, input.y);
  if (!length || speed<=0 || dt<=0) return position;
  const dx = input.x / length * speed * dt, dy = input.y / length * speed * dt;
  const halfWidth=8,footHeight=14,footOffset=2;
  const collides=(x:number,y:number):boolean=>blockers.some(rect=>
    x+halfWidth>rect.x&&x-halfWidth<rect.x+rect.width&&
    y+footOffset>rect.y&&y-footHeight<rect.y+rect.height);
  let x = position.x, y = position.y;
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/4));
  const stepX=dx/steps,stepY=dy/steps;
  for(let step=0;step<steps;step++){
    if(stepX&&!collides(x+stepX,y))x+=stepX;
    if(stepY&&!collides(x,y+stepY))y+=stepY;
  }
  return { x, y };
}
