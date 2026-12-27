/** Shared, deterministic cottage art. One original palette/geometry source for
 * the in-world texture and the tiny house-menu previews. Coordinates are in
 * the existing world footprint; no gameplay collision or plot data is here. */
type Rect={kind:'rect';x:number;y:number;w:number;h:number;color:number;alpha:number};
type Ellipse={kind:'ellipse';x:number;y:number;w:number;h:number;color:number;alpha:number};
export type CottageMark=Rect|Ellipse;
const ink=0x4a3028,wood=0x6c4532,woodLight=0xb27b50,woodDark=0x54372d;
const glass=0x63a5a4,glassLight=0xb6ded2,glassDark=0x397b80;
const foundations=[0x857263,0xa08a70,0xb59e81];
const palette=[
  {roof:[0x713f30,0xa45b3c,0xb96c48,0xc58053,0xe6aa75],wall:0xd9ae78,wallShade:0xb48153,wallLight:0xe8c795,trim:0xd99c61},
  {roof:[0x713831,0xa5523b,0xb96145,0xcc7653,0xf0af77],wall:0xe7c292,wallShade:0xc19268,wallLight:0xf2d7a8,trim:0xe1ab66},
  {roof:[0x294c50,0x397071,0x488c85,0x53998b,0x89c5ac],wall:0xe6ce9d,wallShade:0xbda279,wallLight:0xf4dfb5,trim:0xd7ab6c},
  {roof:[0x35445b,0x4a5f80,0x6079a1,0x6f87a8,0xa2afcc],wall:0xe8d6ae,wallShade:0xc3ab82,wallLight:0xf9e6c1,trim:0xdcb777},
  {roof:[0x53364d,0x77445b,0x99536f,0xac6681,0xd099a2],wall:0xead9b7,wallShade:0xbca588,wallLight:0xffeac7,trim:0xe0b978}
] as const;
const cache=new Map<string,readonly CottageMark[]>();
export const cottageSpan=(level:number)=>(3+Math.max(1,Math.min(5,Math.trunc(level)))*2)*32;

export function cottageArtwork(w:number,level:number):readonly CottageMark[]{
  const l=Math.max(1,Math.min(5,Math.trunc(level))),key=w+':'+l;
  const existing=cache.get(key);if(existing)return existing;
  const marks:CottageMark[]=[],p=palette[l-1]!,[roofDark,roofMid,roofLight,roofBright,roofEdge]=p.roof;
  const box=(x:number,y:number,width:number,height:number,color:number,alpha=1)=>{
    if(width>0&&height>0)marks.push({kind:'rect',x:Math.round(x),y:Math.round(y),w:Math.round(width),h:Math.round(height),color,alpha});
  };
  const ellipse=(x:number,y:number,width:number,height:number,color:number,alpha=1)=>{
    marks.push({kind:'ellipse',x,y,w:width,h:height,color,alpha});
  };
  const mid=w/2;
  // Layered shadow and connected stone plinth: the cottage actually sits on its base.
  ellipse(mid,124,w+12,23,0x274132,.24);
  ellipse(mid,124,w-8,13,0x253b30,.35);
  box(6,110,w-12,14,ink);box(9,111,w-18,11,foundations[0]!);
  for(let x=10,i=0;x<w-11;x+=15,i++){
    const width=Math.min(14,w-10-x);
    box(x,113,width,7,foundations[i%foundations.length]!);
    box(x+1,113,width-3,2,0xcdb79a);
  }
  box(8,121,w-16,3,woodDark);

  // Main facade reaches all the way to the roof under the continuous eave.
  box(7,30,w-14,89,ink);box(11,34,w-22,80,p.wall);
  box(11,36,w-22,19,p.wallShade);box(12,57,w-24,2,p.wallLight);
  if(l<=2){
    for(let x=16;x<w-14;x+=10){box(x,57,2,53,p.wallShade);box(x+2,59,1,47,p.wallLight);}
  }else{
    for(let y=72;y<112;y+=10)for(let x=17+(y%20===2?10:0);x<w-16;x+=23){
      box(x,y,Math.min(14,w-x-15),1,p.wallShade,.58);
      box(x+1,y-1,Math.min(9,w-x-15),1,p.wallLight,.7);
    }
  }
  box(11,112,w-22,3,woodDark);box(11,109,w-22,3,p.trim);
  const post=(x:number,y:number,h:number,wide=7)=>{
    box(x,y,wide,h,ink);box(x+2,y+1,wide-3,h-2,wood);
    box(x+2,y+3,2,h-6,woodLight);box(x+1,y+h-5,wide-2,4,p.trim);
  };
  // Timber frame and continuous eave are connected, not a separate hovering roof.
  post(10,46,69,8);post(w-18,46,69,8);
  if(l>=3){post(mid-46,46,69,7);post(mid+39,46,69,7);}
  // Two distinct roof materials: long tiled slopes and stepped gable fronts.
  // Each roof band covers the preceding band; all eaves meet walls or posts.
  const tiledBand=(left:number,right:number,y:number,h:number,row:number)=>{
    box(left,y,right-left,h,roofDark);
    const innerLeft=left+2,innerRight=right-2;
    for(let x=innerLeft-(row%2)*7,i=0;x<innerRight;x+=15,i++){
      const a=Math.max(innerLeft,x),b=Math.min(innerRight,x+14),width=b-a;
      if(width<2)continue;
      const color=[roofMid,roofLight,roofMid,roofBright,roofLight][(i*7+row*3)%5]!;
      box(a,y+1,width,Math.max(1,h-2),color);
      if(width>4){box(a+1,y+1,width-3,1,roofEdge,.58);box(b-2,y+2,1,Math.max(1,h-3),roofDark,.48);}
      if(width>6&&((i+row)%4===0))box(a+2,y+h-3,5,1,roofBright,.7);
    }
  };
  const mainTop=[-29,-39,-48,-58,-65][l-1]!;
  // Chimneys rise from the rear of the roof, whose tiles overlap their bases.
  const chimney=(x:number,y:number)=>{
    box(x,y,22,39,ink);box(x+3,y+3,16,34,0xa86c51);box(x+3,y+4,6,31,0xc79168);
    for(let row=0;row<4;row++){box(x+3,y+9+row*7,16,2,0x80513c);box(x+7+(row%2)*7,y+3+row*7,2,6,0x87533d);}
    box(x-2,y-3,26,8,ink);box(x,y-2,22,4,0xc6a88c);box(x+5,y,12,3,0x51382f);
  };
  if(l>=2)chimney(w-43,mainTop-16);
  if(l===5)chimney(22,mainTop-11);
  // Raised main roof occupies the existing empty space above the house.
  // Its bottom edge overlaps the facade by 16 px.
  const mainRows=Math.ceil((44-mainTop)/7);
  const ridgeInset=l<=2?26:34;
  for(let row=0;row<mainRows;row++){
    const y=mainTop+row*7,height=Math.min(7,44-y);
    const inset=Math.round(ridgeInset*(1-(row+1)/mainRows)/2)*2;
    tiledBand(inset,w-inset,y,height,row);
  }
  box(ridgeInset-1,mainTop-3,w-2*ridgeInset+2,5,ink);
  box(ridgeInset+1,mainTop-3,w-2*ridgeInset-2,2,roofEdge);
  box(0,42,w,8,ink);box(2,42,w-4,3,roofBright);box(3,49,w-6,3,wood);
  box(9,51,w-18,4,woodDark);
  // Rafter ends under the drip edge provide readable structural attachment.
  for(let x=12;x<w-12;x+=21)box(x,49,5,6,woodDark);

  function glazedWindow(x:number,y:number,width=25,height=28,shutters=l>=2,flowers=false){
    if(shutters){
      const shutter=l>=3?0x53785f:0xa97850,shadow=l>=3?0x365544:0x70492f;
      box(x-5,y+2,6,height-5,woodDark);box(x-4,y+3,4,height-7,shutter);
      box(x+width-1,y+2,6,height-5,woodDark);box(x+width,y+3,4,height-7,shutter);
      for(let k=5;k<height-4;k+=5){box(x-4,y+k,4,1,shadow);box(x+width,y+k,4,1,shadow);}
    }
    box(x,y,width,height,ink);box(x+3,y+3,width-6,height-6,woodLight);
    box(x+5,y+5,width-10,height-10,glassDark);box(x+5,y+5,width-10,Math.floor((height-10)/2),glass);
    box(x+6,y+6,Math.max(3,width-14),3,glassLight);box(x+6,y+10,3,6,0x95c9c2);
    box(x+Math.floor(width/2)-1,y+4,3,height-8,woodDark);
    box(x+4,y+Math.floor(height/2)-1,width-8,3,woodDark);
    box(x-2,y+height-1,width+4,4,ink);box(x-1,y+height-1,width+2,2,p.trim);
    if(flowers){
      box(x-2,y+height+3,width+4,6,woodDark);box(x,y+height+3,width,4,0xb9774d);
      for(let k=1;k<width-3;k+=5){box(x+k,y+height,5,5,0x57854b);box(x+k+1,y+height-2,3,3,k%2?0xf1cc75:0xd88475);}
    }
  }
  // A stepped front gable has a solid wall behind it and tiled rake boards
  // following the slope; the base is joined to the lower roof or porch.
  function gable(cx:number,peak:number,eave:number,halfWidth:number,endY:number,window:boolean){
    const baseY=eave,wallInset=5;
    box(cx-halfWidth+wallInset,baseY-5,(halfWidth-wallInset)*2,endY-baseY+5,ink);
    box(cx-halfWidth+wallInset+3,baseY-3,(halfWidth-wallInset-3)*2,endY-baseY-1,p.wallLight);
    for(let x=cx-halfWidth+11;x<cx+halfWidth-9;x+=11)box(x,baseY+1,1,Math.max(1,endY-baseY-5),p.wallShade);
    box(cx-halfWidth+wallInset+3,baseY+1,(halfWidth-wallInset-3)*2,7,p.wallShade);
    box(cx-halfWidth+wallInset+3,endY-5,(halfWidth-wallInset-3)*2,3,p.trim);
    box(cx-halfWidth+wallInset+1,endY-2,(halfWidth-wallInset-1)*2,3,woodDark);
    const rows=Math.max(1,Math.ceil((baseY-peak)/4));
    for(let row=0;row<rows;row++){
      const y=peak+row*4,r=Math.max(4,Math.round((halfWidth*(row+1)/rows)/2)*2),h=Math.min(4,baseY-y);
      if(h<=0)continue;
      tiledBand(cx-r-2,cx+r+2,y,h,row);
      box(cx-r,y,3,h,roofBright);box(cx+r-3,y,3,h,roofDark);
      if(r>10)box(cx-r+3,y,Math.max(2,r-4),1,roofEdge,.58);
    }
    box(cx-halfWidth-2,baseY-1,halfWidth*2+4,5,ink);
    box(cx-halfWidth,baseY-1,halfWidth*2,2,roofBright);
    box(cx-halfWidth+5,baseY+4,halfWidth*2-10,3,woodDark);
    if(window){
      const winWidth=Math.min(29,Math.max(19,halfWidth-5));
      const winHeight=Math.min(34,Math.max(18,endY-baseY-15));
      const wy=baseY+Math.max(8,Math.floor((endY-baseY-winHeight)/2));
      if(halfWidth>=44&&l>=3){
        const dx=Math.floor(halfWidth*.43);
        glazedWindow(cx-dx-Math.floor(winWidth/2),wy,winWidth,winHeight,false,false);
        glazedWindow(cx+dx-Math.floor(winWidth/2),wy,winWidth,winHeight,false,false);
        box(cx-2,baseY+5,4,endY-baseY-10,wood);
        box(cx-1,baseY+8,1,endY-baseY-14,woodLight);
      }else glazedWindow(cx-Math.floor(winWidth/2),wy,winWidth,winHeight,false,false);
    }
  }
  // Roof tiers: attic window, raised central dormer, then asymmetric
  // timber-frame wing details and a larger manor facade at the top tier.
  if(l===2)gable(mid,-52,-19,26,16,true);
  if(l>=3){
    const peak=l===3?-83:l===4?-99:-112;
    const eave=l===3?-37:l===4?-44:-52;
    const hw=l===3?45:l===4?52:61;
    gable(mid,peak,eave,hw,33,true);
    box(mid-hw+7,29,hw*2-14,4,p.trim);
    box(mid-hw+8,33,hw*2-16,3,woodDark);
  }
  if(l>=4){
    const half=l===5?46:40,peak=l===5?-62:-53,eave=l===5?-12:-8;
    for(const x of [half+2,w-half-2]){
      gable(x,peak,eave,half,46,true);
      box(x-half+7,40,half*2-14,4,p.trim);
      box(x-half+6,44,half*2-12,4,woodDark);
    }
  }

  // Main front windows stay at the original lamp coordinates and below eaves.
  const farLeft=l<=2?31:34,farRight=w-farLeft;
  const frontWindow=(cx:number)=>glazedWindow(cx-13,55,26,27,l>=2,true);
  frontWindow(farLeft);frontWindow(farRight);
  if(l>=3){frontWindow(mid-73);frontWindow(mid+73);}
  if(l===5){
    frontWindow(mid-127);frontWindow(mid+127);
    // Decorative panels are attached to the wall, not detached flags.
    for(const cx of [mid-104,mid+104]){
      box(cx-4,53,8,30,woodDark);box(cx-2,54,4,26,0xa8585d);box(cx-2,56,4,2,p.trim);
    }
  }

  // Entrance: attached porch roof, visible supporting columns and a door
  // grounded by stepped masonry. Wider porch as the house level increases.
  const doorHalf=l===1?12:l===2?15:l===5?22:17;
  const porchHalf=l===1?23:l===2?29:l===3?34:l===4?38:43;
  const doorTop=78;
  box(mid-doorHalf-3,doorTop-3,(doorHalf+3)*2,42,ink);
  box(mid-doorHalf,doorTop,doorHalf*2,37,woodDark);
  box(mid-doorHalf+2,doorTop+2,doorHalf*2-4,34,0x99603e);
  for(let x=mid-doorHalf+4;x<mid+doorHalf-3;x+=7)box(x,doorTop+3,2,32,0x74462f);
  if(l>=4){
    box(mid-2,doorTop+1,4,35,ink);
    for(const dx of [-9,7]){box(mid+dx-3,doorTop+7,7,11,ink);box(mid+dx-2,doorTop+8,5,8,glassLight);box(mid+dx,doorTop+24,3,3,p.trim);}
  }else{
    box(mid-7,doorTop+6,14,12,ink);box(mid-5,doorTop+8,10,8,glass);box(mid-4,doorTop+9,8,2,glassLight);
    box(mid+doorHalf-7,doorTop+24,3,4,p.trim);
  }
  // The porch canopy connects directly to the wall and rests on posts.
  const porchPeak=52,porchEave=72;
  gable(mid,porchPeak,porchEave,porchHalf,porchEave+7,false);
  // Gold trim and timber beams under canopy.
  box(mid-porchHalf+2,porchEave+4,porchHalf*2-4,4,wood);
  post(mid-porchHalf+3,porchEave+6,43,7);post(mid+porchHalf-10,porchEave+6,43,7);
  if(l>=2){
    box(mid-porchHalf+8,porchEave+9,7,5,p.trim);
    box(mid+porchHalf-15,porchEave+9,7,5,p.trim);
  }
  for(let row=0;row<3;row++){
    const width=porchHalf*2-8+row*8,y=119+row*4;
    box(mid-width/2,y,width,5,ink);box(mid-width/2+2,y,width-4,3,row===0?0xd8bc92:0xbda382);
    box(mid-width/2+3,y,width-6,1,p.wallLight);
  }
  cache.set(key,marks);
  return marks;
}

const previews=new Map<number,string>();
export function cottageThumbnail(level:number):string{
  const l=Math.max(1,Math.min(5,Math.trunc(level)));
  const known=previews.get(l);if(known)return known;
  const marks=cottageArtwork(cottageSpan(l),l),w=cottageSpan(l);
  const top=Math.min(...marks.map(m=>m.kind==='rect'?m.y:m.y-m.h/2))-4;
  const color=(n:number)=>'#'+n.toString(16).padStart(6,'0');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 '+top+' '+(w+16)+' '+(140-top)+'" aria-hidden="true" shape-rendering="crispEdges">'+marks.map(m=>{
    const fill=' fill="'+color(m.color)+'"'+(m.alpha!==1?' opacity="'+m.alpha+'"':'');
    return m.kind==='rect'?'<rect x="'+m.x+'" y="'+m.y+'" width="'+m.w+'" height="'+m.h+'"'+fill+'/>':'<ellipse cx="'+m.x+'" cy="'+m.y+'" rx="'+m.w/2+'" ry="'+m.h/2+'"'+fill+'/>';
  }).join('')+'</svg>';
  const thumbnail='<img class="house-art" alt="" aria-hidden="true" src="data:image/svg+xml,'+encodeURIComponent(svg)+'">';
  previews.set(l,thumbnail);return thumbnail;
}
