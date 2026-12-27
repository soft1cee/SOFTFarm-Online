import { tileToWorld, worldToTile } from './topDown';

/** Persistent logical addresses MUST remain identical to all existing saves/RPCs.
 * New layout: transpose the six old western subbeds and place them beside the
 * six eastern subbeds under one fence. Never transform snapshot coordinates.
 */
export function isGardenTile(col:number,row:number):boolean {
  if(!Number.isInteger(col)||!Number.isInteger(row))return false;
  const east=col>=4&&col<=16&&col!==10&&row>=10&&row<=20&&row!==13&&row!==17;
  const west=col>=-8&&col<=2&&col!==-5&&col!==-1&&row>=9&&row<=21&&row!==15;
  return east||west;
}
const INVALID_OFFSET=1000;
/** Logical crop ID -> physical world tile. Negative sentinel IDs describe
 * non-crop physical cells uniquely, for drag/hit-region deduplication only. */
export function plotTile(col:number,row:number):{x:number;y:number}{
  if(isGardenTile(col,row))return col<=2?{x:row-7,y:col+21}:{x:col+11,y:row+3};
  if(col<=-900&&row<=-900)return{x:col+INVALID_OFFSET,y:row+INVALID_OFFSET};
  return {x:-INVALID_OFFSET,y:-INVALID_OFFSET};
}
/** Physical world tile -> original logical ID. Aisles/outside remain invalid. */
export function visualPlotAddress(x:number,y:number):{x:number;y:number}{
  if(Number.isInteger(x)&&Number.isInteger(y)&&y>=13&&y<=23&&y!==16&&y!==20){
    if(x>=2&&x<=14&&x!==8)return{x:y-21,y:x+7};
    if(x>=15&&x<=27&&x!==21)return{x:x-11,y:y-3};
  }
  return{x:x-INVALID_OFFSET,y:y-INVALID_OFFSET};
}
export const isVisualGardenTile=(x:number,y:number):boolean=>{
  const logical=visualPlotAddress(x,y);return isGardenTile(logical.x,logical.y);
};
export const plotPoint=(col:number,row:number)=>{const tile=plotTile(col,row);return tileToWorld(tile.x,tile.y);};
export const plotAddress=(x:number,y:number)=>{const tile=worldToTile(x,y);return visualPlotAddress(tile.x,tile.y);};
export const GARDEN_FENCE_SEGMENTS=[
  [1,12,7,12],[9,12,20,12],[22,12,28,12],
  [1,24,7,24],[9,24,20,24],[22,24,28,24],
  [1,12,1,24],[28,12,28,15],[28,17,28,19],[28,21,28,24],
] as const;
/** Only the intended interior aisles and external gate approaches are roads. */
export function gardenRoad(x:number,y:number):boolean|undefined{
  if(x>=1&&x<=28&&y>=12&&y<=24)return (x===8||x===21||y===16||y===20)&&!isVisualGardenTile(x,y);
  if((y===11||y===25)&&(x===8||x===21))return true;
  return undefined;
}
