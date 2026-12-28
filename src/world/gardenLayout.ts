import { tileToWorld, worldToTile } from './topDown';

/** Preserve every legacy logical address, and add only the nine new IDs.
 * Visual 5x5 beds (each 3x3), uniform single-tile aisles, one perimeter.
 * Never transform or rewrite any snapshot crop address. */
const oldRows=[13,17,21,27,31,35];
const START_X=8,START_Y=15;
const INVALID_OFFSET=1000;
function legacy(col:number,row:number):boolean{
  return col>=4&&col<=16&&col!==10&&row>=10&&row<=20&&row!==13&&row!==17||
    col>=-8&&col<=2&&col!==-5&&col!==-1&&row>=9&&row<=21&&row!==15;
}
const added=(col:number,row:number)=>col>=17&&col<=19&&row>=10&&row<=12;
export function isGardenTile(col:number,row:number):boolean {
  return Number.isInteger(col)&&Number.isInteger(row)&&(legacy(col,row)||added(col,row));
}
export function plotTile(col:number,row:number):{x:number;y:number}{
  if(!isGardenTile(col,row)){
    if(col<=-900&&row<=-900)return{x:col+INVALID_OFFSET,y:row+INVALID_OFFSET};
    return {x:-INVALID_OFFSET,y:-INVALID_OFFSET};
  }
  let idx=24,dx=col-17,dy=row-10;
  if(legacy(col,row)){
    const ox=col<=2?row+5:col+10,oy=col<=2?col+35:row+3;
    const oldBr=oldRows.findIndex(y=>oy>=y&&oy<y+3),oldBc=ox<20?0:1;
    const u=ox-(oldBc===0?14:21);
    idx=oldBr*4+oldBc*2+Math.floor(u/3);
    dx=u%3;dy=oy-oldRows[oldBr]!;
  }
  return {x:START_X+4*(idx%5)+dx,y:START_Y+4*Math.floor(idx/5)+dy};
}
export function visualPlotAddress(x:number,y:number):{x:number;y:number}{
  const u=x-START_X,v=y-START_Y;
  if(Number.isInteger(x)&&Number.isInteger(y)&&u>=0&&u<19&&v>=0&&v<19&&u%4<3&&v%4<3){
    const idx=Math.floor(v/4)*5+Math.floor(u/4),dx=u%4,dy=v%4;
    if(idx===24)return{x:17+dx,y:10+dy};
    const oldBr=Math.floor(idx/4),oldBc=Math.floor((idx%4)/2),half=idx%2;
    const ox=(oldBc===0?14:21)+half*3+dx,oy=oldRows[oldBr]!+dy;
    return oldBr>=3?{x:oy-35,y:ox-5}:{x:ox-10,y:oy-3};
  }
  return{x:x-INVALID_OFFSET,y:y-INVALID_OFFSET};
}
export const isVisualGardenTile=(x:number,y:number):boolean=>{
  const logical=visualPlotAddress(x,y);return isGardenTile(logical.x,logical.y);
};
export const plotPoint=(col:number,row:number)=>{const tile=plotTile(col,row);return tileToWorld(tile.x,tile.y);};
export const plotAddress=(x:number,y:number)=>{const tile=worldToTile(x,y);return visualPlotAddress(tile.x,tile.y);};
// Gates align with one-tile aisles, never with planted cells. Continuous
// perimeter except entrances (one each at north/south/east/west).
export const GARDEN_FENCE_SEGMENTS=[
  [7,14,18,14],[20,14,27,14],
  [7,34,18,34],[20,34,27,34],
  [7,14,7,25],[7,27,7,34],
  [27,14,27,25],[27,27,27,34],
] as const;
/** Grass aisles all equal; only short perimeter approaches connect the roads.
 * Crop and fence interior overrides the old two-tile cross-zone road. */
export function gardenRoad(x:number,y:number):boolean|undefined{
  if(x>=7&&x<=27&&y>=14&&y<=34)return (x===19&&(y===14||y===34))||((x===7||x===27)&&y===26);
  if(x===19&&((y>=11&&y<=13)||(y>=35&&y<=37)))return true;
  if(y===26&&x>=5&&x<=6)return true;
  if(y>=25&&y<=26&&x>=28&&x<=30)return true;
  if(y>=25&&y<=26&&x>=12&&x<=27)return false;
  return undefined;
}
