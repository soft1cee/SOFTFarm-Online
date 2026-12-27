import { tileToWorld, worldToTile } from './topDown';

/** Persistent logical addresses MUST remain identical to all existing saves/RPCs.
 * New layout: transpose the six old western subbeds and place them beneath the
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
  if(isGardenTile(col,row))return col<=2?{x:row+5,y:col+35}:{x:col+10,y:row+3};
  if(col<=-900&&row<=-900)return{x:col+INVALID_OFFSET,y:row+INVALID_OFFSET};
  return {x:-INVALID_OFFSET,y:-INVALID_OFFSET};
}
/** Physical world tile -> original logical ID. Aisles/outside remain invalid. */
export function visualPlotAddress(x:number,y:number):{x:number;y:number}{
  if(Number.isInteger(x)&&Number.isInteger(y)&&x>=14&&x<=26&&x!==20){
    if(y>=13&&y<=23&&y!==16&&y!==20)return{x:x-10,y:y-3};
    if(y>=27&&y<=37&&y!==30&&y!==34)return{x:y-35,y:x-5};
  }
  return{x:x-INVALID_OFFSET,y:y-INVALID_OFFSET};
}
export const isVisualGardenTile=(x:number,y:number):boolean=>{
  const logical=visualPlotAddress(x,y);return isGardenTile(logical.x,logical.y);
};
export const plotPoint=(col:number,row:number)=>{const tile=plotTile(col,row);return tileToWorld(tile.x,tile.y);};
export const plotAddress=(x:number,y:number)=>{const tile=worldToTile(x,y);return visualPlotAddress(tile.x,tile.y);};
export const GARDEN_FENCE_SEGMENTS=[
  [13,12,19,12],[21,12,27,12],
  [13,38,19,38],[21,38,27,38],
  [13,12,13,24],[13,27,13,38],
  [27,12,27,24],[27,27,27,38],
] as const;
/** Only the intended interior aisles and external gate approaches are roads.
 * A continuous two-tile path at y25–26 connects the river bridge. */
export function gardenRoad(x:number,y:number):boolean|undefined{
  if(y>=25&&y<=26&&x>=12&&x<=30)return true;
  if(x>=13&&x<=27&&y>=12&&y<=38)return (x===20||y===16||y===20||y===24||y===30||y===34)&&!isVisualGardenTile(x,y);
  if((y===11||y===39)&&x===20)return true;
  return undefined;
}
