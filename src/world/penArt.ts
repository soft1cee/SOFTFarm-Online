/** Original pixel-art livestock buildings and their existing decorative
 * fixtures. All primitives are local to unchanged gameplay footprints. */
import type { AnimalKind } from '../simulation/management';
import type { CottageMark } from './houseArt';

const ink=0x4a3028,wood=0x6c4532,woodDark=0x54372d,woodLight=0xb27b50,trim=0xd7a66a;
const glass=0x649e9c,glassDark=0x3f7475,glassLight=0xb4d9c9;
const stones=[0x8e7965,0xa48e75,0xb8a082];
const styles={
  chicken:{top:-17,roof:[0x713f30,0xa45b3c,0xb96c48,0xd08a59,0xe6aa75],wall:0xd9aa70,shade:0x9f704a,light:0xefc98d,door:0xab7546},
  pig:{top:-23,roof:[0x395247,0x617762,0x748d71,0x859d7f,0xb5c29a],wall:0xd2a090,shade:0xa8776c,light:0xe9bba6,door:0x995d47},
  cow:{top:-28,roof:[0x35445b,0x4a5f80,0x6079a1,0x6f87a8,0xa2afcc],wall:0xe6cead,shade:0xbaa583,light:0xf5e3c3,door:0x98603c}
} as const;
const cache=new Map<string,readonly CottageMark[]>();
const builder=()=>{
  const marks:CottageMark[]=[];
  const box=(x:number,y:number,w:number,h:number,color:number,alpha=1)=>{
    if(w>0&&h>0)marks.push({kind:'rect',x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h),color,alpha});
  };
  const ellipse=(x:number,y:number,w:number,h:number,color:number,alpha=1)=>{
    marks.push({kind:'ellipse',x,y,w,h,color,alpha});
  };
  return {marks,box,ellipse};
};
export const PEN_BARN_W=128,PEN_BARN_H=96,PEN_BARN_PAD_X=4,PEN_BARN_PAD_TOP=34;

export function penBarnArtwork(kind:AnimalKind):readonly CottageMark[]{
  const key='barn-'+kind,existing=cache.get(key);if(existing)return existing;
  const {marks,box,ellipse}=builder(),s=styles[kind],w=PEN_BARN_W;
  const [roofDark,roofMid,roofLight,roofBright,roofEdge]=s.roof;
  // Ground shadow and stone base physically connect the building to the soil.
  ellipse(64,92,134,19,0x274132,.24);ellipse(64,93,120,10,0x253b30,.35);
  box(6,85,116,11,ink);box(8,86,112,8,stones[0]!);
  for(let i=0,x=9;x<119;x+=12,i++){
    const width=Math.min(11,119-x);box(x,87,width,6,stones[i%3]!);box(x+1,87,Math.max(1,width-3),1,0xd2b995);
  }
  // Facade is under the eaves, never separated from the roof by air.
  box(6,27,116,60,ink);box(10,30,108,56,s.wall);
  box(10,31,108,12,s.shade);box(10,84,108,4,woodDark);
  if(kind==='pig'){
    for(let row=0;row<4;row++)for(let x=11-(row%2)*8;x<118;x+=16){
      const a=Math.max(10,x),b=Math.min(118,x+15);if(b>a){box(a,45+row*9,b-a,7,row%2?s.wall:s.light);box(a,45+row*9,b-a,1,s.light);}
    }
  }else{
    for(let x=14;x<115;x+=9){box(x,43,1,40,s.shade);box(x+1,44,1,38,s.light);}
  }
  const post=(x:number,y:number,h:number)=>{
    box(x,y,7,h,ink);box(x+2,y+1,4,h-2,wood);box(x+2,y+3,1,h-6,woodLight);
  };
  post(9,37,49);post(112,37,49);
  box(8,83,112,3,trim);box(8,86,112,2,woodDark);
  if(kind==='cow'){box(16,70,96,2,woodLight);box(16,72,96,2,woodDark);}
  // Hand-laid, staggered tile rows with solid slope edge and connected eave.
  const rows=Math.ceil((35-s.top)/6),inset=kind==='cow'?24:19;
  for(let row=0;row<rows;row++){
    const y=s.top+row*6,h=Math.min(6,35-y),edge=Math.round(inset*(1-(row+1)/rows)/2)*2;
    box(edge,y,w-edge*2,h,roofDark);
    for(let x=edge+2-(row%2)*6,i=0;x<w-edge-2;x+=12,i++){
      const a=Math.max(edge+2,x),b=Math.min(w-edge-2,x+11),width=b-a;
      if(width<2)continue;
      box(a,y+1,width,Math.max(1,h-2),[roofMid,roofLight,roofMid,roofBright,roofLight][(i*7+row*3)%5]!);
      if(width>4)box(a+1,y+1,width-3,1,roofEdge,.65);
    }
  }
  box(inset-1,s.top-2,w-2*inset+2,4,ink);box(inset+1,s.top-2,w-2*inset-2,2,roofEdge);
  box(0,34,w,6,ink);box(2,34,w-4,3,roofBright);box(5,40,w-10,3,wood);
  for(let x=10;x<118;x+=18)box(x,40,4,5,woodDark);
  // Small roof ventilator sits directly on the roof rows, not hovering.
  if(kind!=='chicken'){
    const vw=kind==='cow'?25:19,vx=Math.round((w-vw)/2),vy=s.top+8;
    box(vx,vy+4,vw,18,ink);box(vx+3,vy+6,vw-6,13,s.wall);
    for(let y=vy+8;y<vy+18;y+=4)box(vx+5,y,vw-10,2,woodDark);
    box(vx-3,vy,vw+6,5,ink);box(vx-2,vy,vw+4,2,roofBright);
  }
  // Side stall windows: chicken wire/wood, pig open air slots, cow glass.
  const window=(x:number,y:number,width:number,height:number)=>{
    box(x-2,y+2,3,height-2,woodDark);box(x+width-1,y+2,3,height-2,woodDark);
    box(x,y,width,height,ink);box(x+3,y+3,width-6,height-6,woodLight);
    box(x+5,y+5,width-10,height-10,kind==='pig'?woodDark:glassDark);
    if(kind==='cow'){
      box(x+5,y+5,width-10,Math.floor((height-10)/2),glass);box(x+6,y+6,width-12,2,glassLight);
      box(x+Math.floor(width/2)-1,y+4,2,height-8,ink);box(x+4,y+Math.floor(height/2),width-8,2,ink);
    }else if(kind==='chicken'){
      for(let dx=7;dx<width-5;dx+=5)box(x+dx,y+5,1,height-10,woodDark);
      for(let dy=7;dy<height-4;dy+=5)box(x+5,y+dy,width-10,1,woodDark);
      box(x+6,y+6,width-12,2,glassLight);
    }else{
      for(let dy=7;dy<height-5;dy+=4)box(x+5,y+dy,width-10,2,woodLight);
    }
    box(x-2,y+height-1,width+4,4,ink);box(x-1,y+height-1,width+2,2,trim);
  };
  window(16,51,20,20);window(92,51,20,20);
  const half=kind==='chicken'?14:kind==='pig'?19:23,doorX=64-half,doorW=half*2,doorY=47;
  box(doorX-3,doorY-3,doorW+6,42,ink);box(doorX,doorY,doorW,38,woodDark);
  box(doorX+2,doorY+2,doorW-4,35,s.door);
  for(let x=doorX+4;x<doorX+doorW-3;x+=6)box(x,doorY+4,1,31,woodDark);
  // A stable-style diagonal brace reads as a functional timber door.
  if(kind==='chicken'){
    box(doorX+3,doorY+5,doorW-6,9,ink);box(doorX+5,doorY+7,doorW-10,5,woodLight);
    box(doorX+3,doorY+23,doorW-6,3,woodDark);box(doorX+doorW-6,doorY+27,3,3,trim);
  }else{
    box(63,doorY+1,2,36,ink);
    for(const dx of [0,half]){
      for(let y=0;y<26;y+=2){
        const d=Math.round((half-6)*y/26);
        box(doorX+3+dx+d,doorY+5+y,2,2,woodDark);
        if(kind==='cow')box(doorX+half-4+dx-d,doorY+5+y,2,2,woodDark);
      }
      box(doorX+dx+half-5,doorY+18,2,4,trim);
    }
    box(doorX+2,doorY+4,doorW-4,2,trim);
  }
  // Roof over the entrance is attached to both wall and timber bracket.
  const awningHalf=half+6;
  box(64-awningHalf+2,43,awningHalf*2-4,6,ink);
  box(64-awningHalf+4,43,awningHalf*2-8,3,roofMid);
  box(64-awningHalf,46,awningHalf*2,4,ink);box(64-awningHalf+1,46,awningHalf*2-2,2,roofBright);
  post(64-awningHalf+1,48,37);post(64+awningHalf-8,48,37);
  box(doorX-4,84,doorW+8,7,ink);box(doorX-2,85,doorW+4,4,0xc4a77d);
  box(doorX-6,90,doorW+12,4,ink);box(doorX-4,90,doorW+8,2,0xd7ba91);
  // Species-specific small decorative grain/vent plaques, inside the barn.
  if(kind==='chicken'){
    box(42,55,8,9,woodDark);box(43,56,6,6,0xf0ce88);box(45,57,2,3,0xffe4a2);
  }else if(kind==='pig'){
    box(42,56,7,7,woodDark);box(43,57,5,4,0xd79981);box(44,58,3,2,0xb77564);
  }else{
    box(40,55,7,9,woodDark);box(41,56,5,6,0xd3a765);box(43,62,1,1,trim);
  }
  cache.set(key,marks);return marks;
}

/** Existing tile coordinates and rail orientation; no fence blockers change. */
export function penFenceArtwork(horizontal:boolean):readonly CottageMark[]{
  const key='fence-'+horizontal,existing=cache.get(key);if(existing)return existing;
  const {marks,box}=builder();
  if(horizontal){
    box(0,24,32,5,0x3b4a34,.24);
    for(const y of [7,20]){
      box(0,y,32,6,woodDark);box(0,y+1,32,3,woodLight);box(0,y+1,32,1,0xe0b178);
      box(8,y+3,21,1,0x9d6c43);
    }
    box(2,2,8,28,ink);box(3,3,6,25,wood);box(3,3,2,24,trim);
    box(2,2,8,4,woodDark);box(3,2,6,1,trim);
    for(const y of [9,22])box(6,y,2,2,0x5d4436);
  }else{
    box(5,0,25,32,0x3b4a34,.18);
    for(const x of [7,20]){
      box(x,0,6,32,woodDark);box(x+1,0,3,32,woodLight);box(x+1,0,1,32,trim);
      box(x+3,8,1,16,0x9d6c43);
    }
    box(2,2,29,8,ink);box(3,3,27,6,wood);box(3,3,26,2,trim);
    box(2,2,5,8,woodDark);box(3,3,2,6,trim);
    for(const x of [10,23])box(x,6,2,2,0x5d4436);
  }
  cache.set(key,marks);return marks;
}

export function penTroughArtwork(kind:AnimalKind):readonly CottageMark[]{
  const key='trough-'+kind,existing=cache.get(key);if(existing)return existing;
  const {marks,box,ellipse}=builder();
  const fill=kind==='chicken'?0xd8b578:kind==='pig'?0x76a8ad:0xc5bc8c;
  const highlight=kind==='chicken'?0xf4d398:kind==='pig'?0xadd7d1:0xe5d8a8;
  ellipse(19,16,38,6,0x274132,.25);
  box(2,3,34,14,ink);box(0,5,38,7,ink);box(2,6,34,9,woodDark);
  box(4,4,30,3,trim);box(5,7,28,6,wood);
  box(7,6,24,6,fill);box(8,6,22,1,highlight);
  for(let x=9;x<29;x+=4)box(x,8,2,2,highlight);
  box(3,13,32,3,wood);box(5,13,28,1,woodLight);
  box(4,15,4,3,woodDark);box(30,15,4,3,woodDark);
  cache.set(key,marks);return marks;
}

export function penGateArtwork():readonly CottageMark[]{
  const key='gate',existing=cache.get(key);if(existing)return existing;
  const {marks,box}=builder();
  box(3,2,7,60,ink);box(4,3,5,57,wood);box(4,4,2,55,trim);
  box(22,2,7,60,ink);box(23,3,5,57,wood);box(23,4,2,55,trim);
  for(const y of [13,43]){
    box(4,y,24,6,woodDark);box(5,y+1,22,3,woodLight);box(6,y+1,20,1,trim);
    box(7,y+2,2,2,ink);box(24,y+2,2,2,ink);
  }
  for(let y=0;y<23;y+=2)box(7+Math.floor(y*.65),18+y,3,3,woodDark);
  box(20,27,5,7,ink);box(21,28,3,4,0xd0ae77);
  cache.set(key,marks);return marks;
}
