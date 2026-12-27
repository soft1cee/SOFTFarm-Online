import { plotAddress, plotPoint, isGardenTile } from '../world/valley';
import {TILE_SIZE} from '../world/topDown';
import type { CropStage } from './farming';

export interface HarvestIntent {col:number;row:number;plantedAt:number}
export const HARVEST_BATCH_SIZE=12;
export const HARVEST_BATCH_WINDOW_MS=120;

// Ready foliage extends about 6px beyond the top edge of its 32px soil
// cell. The crop one row below is painted in front of the soil behind it.
// Only use that tiny overhang when an actual rendered plant occupies it.
export function cropVisualAddress(x:number,y:number,stageAt:(col:number,row:number)=>CropStage|null|undefined):{x:number;y:number}{
  const base=plotAddress(x,y),below=plotAddress(x,y+TILE_SIZE);
  if(!isGardenTile(below.x,below.y))return base;
  const stage=stageAt(below.x,below.y);
  const height=stage==='ready'?22:stage==='growing'?18:16;
  const center=plotPoint(below.x,below.y);
  if(height>16&&Math.abs(x-center.x)<=13&&y>=center.y-height&&y<center.y-16)return below;
  return base;
}
