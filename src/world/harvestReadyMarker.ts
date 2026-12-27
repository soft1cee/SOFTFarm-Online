import type { Plot } from '../simulation/farming';
import type { CropArtFrame } from './cropArtwork';

const knownCrops=new Set(['turnip','carrot','potato','tomato','pumpkin']);

// The existing frame 10 is gated by FarmingState.stage==='ready'.
// Never mark a dry, missing/invalid, foreign or pending-harvest crop.
export function needsHarvestMarker(plot:Pick<Plot,'plantedAt'|'wateredAt'|'plantedBy'|'cropId'|'cropLevel'>,frame:CropArtFrame|null,player:string|undefined,home:boolean,pendingHarvest:boolean):boolean {
  return frame===10&&Number.isFinite(plot.plantedAt)&&Number.isFinite(plot.wateredAt)
    &&!!plot.cropId&&knownCrops.has(plot.cropId)
    &&Number.isInteger(plot.cropLevel)&&plot.cropLevel!>=1&&plot.cropLevel!<=5
    &&!pendingHarvest&&(plot.plantedBy?plot.plantedBy===player:home);
}

// Original outlined golden four-point glint, intentionally distinct from blue water.
export const HARVEST_MARKER_WIDTH=11,HARVEST_MARKER_HEIGHT=11;
const pixels=[
  '.....o.....',
  '.....go....',
  '....ogo....',
  '....gwg....',
  '..ogwwggo..',
  'ogwwwwwwgo.',
  '..ogwwggo..',
  '....gwg....',
  '....ogo....',
  '.....go....',
  '.....o.....',
] as const;
const colors:Record<string,number>={o:0x865b31,g:0xf7c75f,w:0xfff7c3};
export function harvestMarkerPixels(draw:(x:number,y:number,color:number)=>void):void {
  for(let y=0;y<pixels.length;y++)for(let x=0;x<pixels[y]!.length;x++){
    const color=colors[pixels[y]![x]!];if(color!==undefined)draw(x,y,color);
  }
}
