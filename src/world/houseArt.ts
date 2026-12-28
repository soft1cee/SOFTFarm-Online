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
  const l=Math.max(1,Math.min(10,Math.trunc(level))),key=w+':'+l;
  const existing=cache.get(key);if(existing)return existing;
  if(l>5){const art=estateArtwork(w,l);cache.set(key,art);return art;}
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

/** Premium estates share the final cottage footprint. Architectural silhouettes,
 * not world positions, distinguish the later levels. All strokes remain cached. */
function estateArtwork(w:number,l:number):readonly CottageMark[]{
  const a:CottageMark[]=[],mid=Math.round(w/2);
  const p=[
    {dark:0x594331,main:0xa96b42,light:0xd49b5d,wall:0xe7c89c,shade:0xbb956c,trim:0xf1d8a5},
    {dark:0x315050,main:0x588b80,light:0x98b99b,wall:0xe9d7ab,shade:0xb4aa86,trim:0xf5e1b5},
    {dark:0x45383a,main:0x995d50,light:0xcd9872,wall:0xf2d4a3,shade:0xb38e6e,trim:0xf7dfa9},
    {dark:0x354557,main:0x617b96,light:0xa4bacb,wall:0xe4ded1,shade:0xa9a7a0,trim:0xf9edcd},
    {dark:0x524551,main:0x89677a,light:0xd8b2a7,wall:0xf7e4c3,shade:0xc2a88e,trim:0xf7d58d},
  ][l-6]!;
  const b=(x:number,y:number,w:number,h:number,color:number,alpha=1)=>{if(w>0&&h>0)a.push({kind:'rect',x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h),color,alpha})};
  const e=(x:number,y:number,w:number,h:number,color:number,alpha=1)=>a.push({kind:'ellipse',x,y,w,h,color,alpha});
  e(mid,124,w+12,23,0x274132,.24);e(mid,124,w-8,13,0x253b30,.35);
  const stone=(x:number,y:number,wide:number,h:number,color=p.wall)=>{b(x,y,wide,h,ink);b(x+3,y+3,wide-6,h-6,color);for(let row=0;row<h-7;row+=10)for(let i=0;i<wide-8;i+=23){let dx=i+(row%20?8:0);if(dx+5<wide-7){b(x+4+dx,y+5+row,Math.min(15,wide-8-dx),1,p.shade,.6);b(x+4+dx,y+4+row,Math.min(12,wide-8-dx),1,p.trim,.6)}}};
  const beam=(x:number,y:number,wide:number,h:number)=>{b(x,y,wide,h,ink);b(x+1,y+1,wide-2,h-2,wood);b(x+2,y+1,2,h-2,woodLight)};
  const cornice=(x:number,y:number,wide:number)=>{b(x,y,wide,6,ink);b(x+2,y+1,wide-4,2,p.trim);b(x+4,y+4,wide-8,2,p.shade)};
  function tiles(cx:number,peak:number,eave:number,half:number,topHalf=0,hip=true){
    const rows=Math.ceil((eave-peak)/6);
    for(let r=0;r<rows;r++){const y=peak+r*6,h=Math.min(6,eave-y),hw=Math.round(topHalf+(half-topHalf)*(r+1)/rows);
      const x=cx-hw,wide=hw*2;b(x,y,wide,h,p.dark);
      for(let j=1-(r%2)*7;j<wide-2;j+=14){const s=Math.max(1,j),n=Math.min(wide-2,j+13)-s;if(n<=0)continue;
        b(x+s,y+1,n,h-2,(j+r)%3===0?p.light:p.main);if(n>4)b(x+s+1,y+1,n-3,1,p.light,.75)}
      if(hip){b(x,y,2,h,p.light);b(x+wide-2,y,2,h,p.dark)}
    }
    b(cx-half-2,eave-2,half*2+4,6,ink);b(cx-half,eave-1,half*2,2,p.light);
  }
  const window=(cx:number,y:number,wide=28,h=29,arch=false,flowers=false)=>{
    const x=cx-Math.round(wide/2),dy=arch?5:0;
    b(x+3,y,wide-6,h,ink);b(x,y+dy,wide,h-dy,ink);
    b(x+3,y+dy+2,wide-6,h-dy-5,p.trim);b(x+5,y+dy+4,wide-10,h-dy-8,glassDark);b(x+5,y+dy+4,wide-10,Math.max(4,h/3),glass);b(x+6,y+dy+5,wide-12,2,glassLight);
    b(cx-1,y+dy+2,3,h-dy-5,woodDark);b(x+3,y+Math.round(h*.56),wide-6,3,woodDark);
    cornice(x-3,y+h-1,wide+6);
    if(flowers){b(x-1,y+h+4,wide+2,5,woodDark);b(x+1,y+h+4,wide-2,3,woodLight);for(let k=3;k<wide-2;k+=5){b(x+k,y+h+1,4,4,0x436c49);b(x+k+1,y+h-1,3,3,k%3?0xdc847b:0xf6ce7b)}}
  }
  const facade=(cx:number,wide:number,top:number,bottom:number)=>{const x=cx-wide/2;stone(x,top,wide,bottom-top);cornice(x-1,top,wide+2);beam(x+3,top+6,6,bottom-top-10);beam(x+wide-9,top+6,6,bottom-top-10)};
  const gable=(cx:number,half:number,peak:number,eave:number,bottom:number,ornate=false)=>{
    facade(cx,half*2-10,eave-7,bottom);
    tiles(cx,peak,eave,half,4);
    const h=Math.min(28,bottom-eave-10);
    if(h>12){window(cx,eave+6,ornate?32:26,h,ornate);if(ornate){beam(cx-half+10,eave+4,4,bottom-eave-10);beam(cx+half-14,eave+4,4,bottom-eave-10)}}
  }
  stone(6,109,w-12,15,0xb79e82);cornice(8,120,w-16);
  // Broad interconnected rear gable roof and front wall.
  facade(mid,w-16,28,118);tiles(mid,l===10?-77:-68,44,mid-2,mid-45);
  for(const x of [32,w-32,128,w-128])window(x,61,27,34,l>=8,true);
  // Layered stonework and outward-facing bays provide depth even at game scale.
  const pillar=(x:number,y:number,h:number,width=10)=>{
    b(x-2,y,width+4,5,ink);b(x,y+1,width,3,p.trim);b(x,y+5,width,h-10,ink);
    b(x+2,y+5,width-4,h-10,p.wall);b(x+2,y+6,2,h-12,p.trim);b(x+width-3,y+6,2,h-12,p.shade);
    b(x-2,y+h-5,width+4,5,ink);b(x,y+h-4,width,2,p.trim);
  };
  const rail=(cx:number,y:number,width:number)=>{
    const x=cx-width/2;b(x,y,width,5,ink);b(x+2,y+1,width-4,2,p.trim);
    for(let k=5;k<width-5;k+=9){b(x+k,y+5,4,12,ink);b(x+k+1,y+5,2,10,p.trim)}
    b(x,y+16,width,6,ink);b(x+2,y+17,width-4,2,p.trim);b(x+4,y+20,width-8,2,p.shade);
    for(let k=11;k<width-11;k+=23)b(x+k,y+22,5,5,woodDark);
  };
  const shutters=(cx:number,y:number,wide:number,h:number)=>{
    for(const x of [cx-wide/2-7,cx+wide/2]){b(x,y+5,7,h-7,ink);b(x+1,y+6,5,h-9,p.main);
      for(let k=9;k<h-3;k+=5)b(x+1,y+k,5,1,p.dark)}
  };
  const bay=(cx:number,top:number,bottom:number,wide:number)=>{
    const left=cx-wide/2;facade(cx,wide,top,bottom);
    // Faceted side wall taper and sill give the bay a projecting silhouette.
    b(left+3,top+6,9,bottom-top-12,p.shade);b(left+wide-12,top+6,9,bottom-top-12,p.shade);
    for(const x of [left+9,left+wide-15])pillar(x,top+4,bottom-top-8,6);
    window(cx,top+10,wide-33,bottom-top-25,true);
    cornice(left-3,bottom-3,wide+6);
  };
  const finial=(cx:number,y:number)=>{
    b(cx-3,y,6,4,p.dark);b(cx-5,y+4,10,3,ink);b(cx-3,y+4,6,2,p.trim);
    b(cx-1,y+7,2,5,p.trim);
  };
  // Level 6: grand hunting lodge; four articulated dormers, a broad timber
  // balcony and glazed bays distinguish this from the smaller Lv5 cottage.
  if(l===6){
    gable(mid,78,-107,-39,45,true);
    for(const x of [61,w-61]){gable(x,53,-88,-25,43,true);bay(x,-12,47,70)}
    for(const cx of [mid-38,mid+38]){window(cx,-24,26,34,true);shutters(cx,-24,26,34)}
    window(mid,-23,24,34,true);rail(mid,11,138);
    for(const cx of [63,w-63]){bay(cx,58,112,72)}
    for(const x of [112,w-121])pillar(x,55,61);
    cornice(13,49,w-26);
  }
  // Level 7: garden estate, two large cross wings under tiered mansard roofs,
  // central conservatory and side galleries with pale masonry supports.
  if(l===7){
    for(const cx of [91,w-91]){
      facade(cx,124,-52,116);
      tiles(cx,-112,-75,42,10);tiles(cx,-75,-32,69,39);
      cornice(cx-64,-27,128);
      for(const x of [cx-33,cx+33]){window(x,-17,29,46,true);shutters(x,-17,29,46)}
      rail(cx,20,107);bay(cx,59,114,84);
      for(const x of [cx-54,cx+45])pillar(x,54,63);
    }
    facade(mid,100,-38,116);tiles(mid,-74,-30,58,22);
    for(const x of [mid-25,mid,mid+25])window(x,-15,21,44,true);
    cornice(mid-51,35,102);rail(mid,30,97);
  }
  // Level 8: elaborate asymmetrical Tudor hall and octagonal oriel tower,
  // high stepped roofs and a strongly modeled projecting two-storey bay.
  if(l===8){
    facade(105,164,-42,118);tiles(105,-112,-40,87,3);
    for(const x of [42,168])pillar(x,-33,142);
    for(const x of [68,142])beam(x,-30,5,84);
    for(let i=0;i<10;i++){b(50+i*5,-23+i*4,5,4,wood);b(157-i*5,-23+i*4,5,4,wood)}
    bay(105,-12,45,74);rail(105,24,117);
    for(const x of [65,145])window(x,60,28,38,true,true);
    facade(w-88,126,-51,119);tiles(w-88,-108,-75,37,3);tiles(w-88,-75,-45,69,36);
    bay(w-88,-34,47,87);cornice(w-133,48,90);bay(w-88,58,114,86);
    for(const x of [w-145,w-41])pillar(x,54,63);
    gable(mid+17,38,-78,-33,27,true);rail(mid+17,12,65);
  }
  // Level 9: stone château with tall towers, peaked tiled spires, elaborate
  // balconies and a broad central portico. Baselines remain fixed.
  if(l===9){
    for(const cx of [62,w-62]){
      facade(cx,95,-49,117);tiles(cx,-112,-72,29,2);tiles(cx,-72,-47,51,29);
      cornice(cx-48,-43,96);
      for(const x of [cx-44,cx+34])pillar(x,-36,151);
      window(cx,-30,33,36,true);rail(cx,-1,74);
      bay(cx,32,91,76);window(cx,89,38,22,true);
    }
    facade(mid,180,-29,117);tiles(mid,-102,-72,49,4);tiles(mid,-72,-28,95,47);
    for(const cx of [mid-48,mid,mid+48])window(cx,-16,36,42,true);
    rail(mid,25,171);
    for(const x of [mid-79,mid-55,mid+45,mid+69])pillar(x,53,63,12);
  }
  // Level 10: royal clock manor; gilded cornices, broad raised central hall,
  // two lantern towers with dome-like caps and deep triple-arched galleries.
  if(l===10){
    for(const cx of [57,w-57]){
      facade(cx,91,-46,117);tiles(cx,-106,-85,27,12);tiles(cx,-85,-47,50,27);finial(cx,-112);
      cornice(cx-46,-43,92);
      for(const x of [cx-43,cx+33])pillar(x,-35,151);
      window(cx,-32,38,41,true);rail(cx,4,75);
      bay(cx,34,91,75);window(cx,87,37,24,true);cornice(cx-46,52,92);
    }
    facade(mid,218,-31,117);tiles(mid,-87,-63,87,75);tiles(mid,-63,-29,113,87);
    facade(mid,120,-116,118);tiles(mid,-152,-114,64,7);
    finial(mid,-158);
    cornice(mid-61,-108,122);
    e(mid,-87,37,37,ink);e(mid,-87,31,31,p.trim);e(mid,-87,25,25,0xffe9be);
    for(const [x,y] of [[0,-10],[10,0],[0,10],[-10,0]])b(mid+x-1,-88+y,2,2,woodDark);
    b(mid-1,-99,2,14,woodDark);b(mid,-88,9,2,woodDark);b(mid-2,-89,4,4,woodDark);
    for(const x of [mid-43,mid+43])pillar(x,-106,91,10);
    cornice(mid-63,-25,126);
    for(const cx of [mid-32,mid,mid+32])window(cx,-17,25,42,true);
    for(const cx of [111,w-111]){
      gable(cx,30,-74,-39,12,true);bay(cx,13,68,48);
      for(const x of [cx-20,cx+10])pillar(x,74,44);
    }
    rail(mid,30,176);cornice(mid-108,50,216);
    for(const x of [mid-88,mid-66,mid+55,mid+77])pillar(x,56,61,12);
  }
  // Entrance shared groundline; columns, double door and visible steps.
  const half=l>=9?53:l===8?48:44;
  b(mid-25,74,50,44,ink);b(mid-21,76,42,40,woodDark);b(mid-19,78,18,37,0xa16d49);b(mid+1,78,18,37,0xa16d49);
  for(const x of [mid-11,mid+10]){b(x-5,82,10,16,ink);b(x-3,84,6,12,glass);b(x-2,85,4,2,glassLight)}
  b(mid-5,102,3,3,p.trim);b(mid+3,102,3,3,p.trim);
  tiles(mid,l>=9?47:50,72,half,half-16);
  pillar(mid-half+5,74,43,l>=9?12:9);pillar(mid+half-16,74,43,l>=9?12:9);
  if(l>=9){cornice(mid-half,74,half*2);for(const x of [mid-35,mid+35]){b(x-3,82,6,11,ink);b(x-2,84,4,6,0xe7bd73)}}
  for(let r=0;r<3;r++){let wide=half*2-10+r*8;b(mid-wide/2,119+r*4,wide,5,ink);b(mid-wide/2+2,119+r*4,wide-4,3,p.shade);b(mid-wide/2+3,119+r*4,wide-6,1,p.trim)}
  // Expand premium estates north without moving their foundation or changing
  // the footprint. Insert real story bands above the ground floor: existing
  // roof geometry is translated upward (never stretched), while masonry,
  // cornices, oriels and additional storeys fill the newly available height.
  const extension=[28,52,80,108,140][l-6]!;
  const seam=52,storyTop=seam-extension;
  for(const m of a){
    if(m.kind==='ellipse'&&m.y<seam){m.y-=extension;}
    if(m.kind==='rect'&&m.y<seam){
      const end=m.y+m.h;
      m.y-=extension;
      if(end>seam)m.h+=extension;
    }
  }
  // A narrow recessed strip gives the extended floor a strong continuous
  // roof-bearing wall, while projecting towers and bays articulate its depth.
  const courses=l<=7?1:l===8?2:l===9?2:3;
  const edge=l<=7?16:l===8?14:12;
  for(let row=0;row<courses;row++){
    const y=storyTop+Math.floor(extension*row/courses),bottom=storyTop+Math.floor(extension*(row+1)/courses),h=bottom-y;
    stone(edge,y,w-edge*2,h,p.wall);
    cornice(edge-1,y,w-edge*2+2);
    const wingWidth=l===6?96:l===7?124:l===8?145:90;
    const wingCenters=l===8?[102,w-87]:[Math.round(wingWidth/2+20),w-Math.round(wingWidth/2+20)];
    for(const cx of wingCenters){
      const left=cx-wingWidth/2;stone(left,y+2,wingWidth,h-2,p.wall);
      b(left+3,y+6,7,Math.max(1,h-9),p.shade);
      b(left+wingWidth-10,y+6,7,Math.max(1,h-9),p.shade);
      pillar(left+5,y+4,h-4,8);pillar(left+wingWidth-13,y+4,h-4,8);
      if(l===7||l===8){
        for(const x of [cx-25,cx+25])window(x,y+8,26,h-16,true);
      }else window(cx,y+8,l>=9?42:34,h-16,l>=7);
      cornice(left-1,bottom-4,wingWidth+2);
    }
    // Central loggia uses tall arched panes and columns with occasional
    // ornamental balconies, instead of duplicating generic square windows.
    const centralHalf=l===6?85:l===7?53:l===8?45:l===9?85:101;
    stone(mid-centralHalf,y+2,centralHalf*2,h-2,p.wall);
    const count=l===7||l===8?2:l>=9?3:3;
    const spacing=Math.floor(centralHalf*2/count);
    for(let i=0;i<count;i++){
      const x=Math.round(mid-centralHalf+spacing*(i+.5));
      window(x,y+7,Math.min(38,spacing-10),h-(l>=8?23:15),l>=7);
      if(l>=9&&i<count-1)pillar(x+Math.floor(spacing/2)-4,y+5,h-7,8);
    }
    pillar(mid-centralHalf+4,y+4,h-4,l>=9?10:7);
    pillar(mid+centralHalf-(l>=9?14:11),y+4,h-4,l>=9?10:7);
    if(l>=8)rail(mid,bottom-19,centralHalf*2-16);
    else cornice(mid-centralHalf-1,bottom-4,centralHalf*2+2);
  }
  if(l===8){
    // Tudor half timber band extends downward into the new story.
    for(const x of [27,174])beam(x,storyTop+7,5,extension-15);
    for(let j=0;j<16;j+=4){b(35+j,storyTop+8+j,5,4,wood);b(169-j,storyTop+8+j,5,4,wood)}
  }
  if(l===10){
    // A genuinely double-height central ballroom replaces repetitive floors:
    // large glowing arched panes, raised pillars and a single deep balcony.
    const y=storyTop+5,bt=seam-2;
    stone(mid-78,y,156,bt-y,p.wall);
    cornice(mid-80,y,160);
    for(const x of [mid-49,mid,mid+49]){
      window(x,y+13,37,63,true);
      b(x-12,y+25,24,4,p.trim);b(x-10,y+30,20,2,glassLight);
      e(x,y+9,13,9,p.trim);
      window(x,y+84,28,31,true);
    }
    for(const x of [mid-74,mid-25,mid+17,mid+62])pillar(x,y+7,71,12);
    rail(mid,y+67,152);
    cornice(mid-80,bt-4,160);
  }
  return a;
}

const previews=new Map<number,string>();
export function cottageThumbnail(level:number):string{
  const l=Math.max(1,Math.min(10,Math.trunc(level)));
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
