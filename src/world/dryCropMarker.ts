import type { Plot } from '../simulation/farming';

// Only planted, unwatered crops need this local reminder. On a friend's farm,
// avoid covering someone else's crops with reminders meant for their owner.
export function needsWaterMarker(plot:Pick<Plot,'plantedAt'|'wateredAt'|'plantedBy'>,player:string|undefined,home:boolean,pendingWater:boolean):boolean {
  return plot.plantedAt!==null&&plot.wateredAt===null&&!pendingWater
    &&(plot.plantedBy?plot.plantedBy===player:home);
}

// One small original pixel-art texture, reused by every dry plot.
export const DRY_MARKER_WIDTH=13,DRY_MARKER_HEIGHT=15;
const pixels=[
  '......o......',
  '.....obo.....',
  '.....obo.....',
  '....obcbo....',
  '....obcbo....',
  '...obcccbo...',
  '...obwccbo...',
  '..obwwccdbo..',
  '..obwcccddo..',
  '..obcccdddo..',
  '..obccdddbo..',
  '...obdddbo...',
  '....obbo.....',
  '.....oo......',
  '.............',
] as const;
const colors:Record<string,number>={o:0x183849,b:0x3184bd,c:0x6fd4ef,w:0xe7fdff,d:0x2569a3};
export function dryMarkerPixels(draw:(x:number,y:number,color:number)=>void):void{
  for(let y=0;y<pixels.length;y++)for(let x=0;x<pixels[y]!.length;x++){
    const color=colors[pixels[y]![x]!];if(color!==undefined)draw(x,y,color);
  }
}
