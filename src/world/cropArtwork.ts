import type {CropId,CropStage} from '../simulation/farming';

/** Local visual frames only. The existing four game stages remain authoritative.
 * 32x40 integer-pixel sprites share a fixed root anchor at (16,28). */
export const CROP_ART_WIDTH=32,CROP_ART_HEIGHT=40,CROP_ART_ORIGIN_Y=28/CROP_ART_HEIGHT;
export type CropArtFrame=0|1|2|3|4|5|6|7|8|9|10;
export interface CropArtRun {x:number;y:number;w:number;color:number;alpha:number}
export function cropArtFrame(stage:CropStage|null,watered:boolean,progress:number):CropArtFrame|null {
  if(stage===null)return null;
  if(!watered)return 0;
  // Clamp to the actual stage; never draw mature fruit ahead of a harvestable crop.
  if(stage==='seed')return progress<.1?1:2;
  if(stage==='sprout')return progress<.32?3:progress<.44?4:5;
  if(stage==='growing')return progress<.66?6:progress<.77?7:progress<.89?8:9;
  return 10;
}
type P=readonly [number,number];
const ink=0x244633, dark=0x2e693e, green=0x4b984b, light=0x78b95b,lime=0xaed36c;
const warmInk=0x69432d;
class Pixels {
  private color=new Int32Array(CROP_ART_WIDTH*CROP_ART_HEIGHT).fill(-1);
  private opacity=new Float32Array(CROP_ART_WIDTH*CROP_ART_HEIGHT);
  pixel(x:number,y:number,color:number,alpha=1){
    x=Math.round(x);y=Math.round(y);
    if(x<0||x>=CROP_ART_WIDTH||y<0||y>=CROP_ART_HEIGHT)return;
    const i=y*CROP_ART_WIDTH+x;this.color[i]=color;this.opacity[i]=alpha;
  }
  box(x:number,y:number,w:number,h:number,c:number,a=1){
    for(let j=0;j<h;j++)for(let i=0;i<w;i++)this.pixel(x+i,y+j,c,a);
  }
  oval(x:number,y:number,rx:number,ry:number,c:number,a=1){
    if(rx<=0||ry<=0)return;
    for(let j=Math.floor(y-ry);j<=Math.ceil(y+ry);j++)for(let i=Math.floor(x-rx);i<=Math.ceil(x+rx);i++)
      if(((i-x)/rx)**2+((j-y)/ry)**2<=1)this.pixel(i,j,c,a);
  }
  poly(pts:readonly P[],c:number){
    const minX=Math.floor(Math.min(...pts.map(p=>p[0]))),maxX=Math.ceil(Math.max(...pts.map(p=>p[0])));
    const minY=Math.floor(Math.min(...pts.map(p=>p[1]))),maxY=Math.ceil(Math.max(...pts.map(p=>p[1])));
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      let inside=false;
      for(let i=0,j=pts.length-1;i<pts.length;j=i++){
        const a=pts[i]!,b=pts[j]!;
        if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
      }
      if(inside)this.pixel(x,y,c);
    }
  }
  line(a:P,b:P,color:number,thick=1){
    const n=Math.max(1,Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))));
    for(let i=0;i<=n;i++){
      const x=Math.round(a[0]+(b[0]-a[0])*i/n),y=Math.round(a[1]+(b[1]-a[1])*i/n);
      this.box(x-Math.floor(thick/2),y-Math.floor(thick/2),thick,thick,color);
    }
  }
  runs():CropArtRun[]{
    const out:CropArtRun[]=[];
    for(let y=0;y<CROP_ART_HEIGHT;y++)for(let x=0;x<CROP_ART_WIDTH;){
      const k=y*CROP_ART_WIDTH+x,c=this.color[k]!,a=this.opacity[k]!;
      if(c<0){x++;continue;}
      let w=1;while(x+w<CROP_ART_WIDTH&&this.color[k+w]===c&&this.opacity[k+w]===a)w++;
      out.push({x,y,w,color:c,alpha:a});x+=w;
    }
    return out;
  }
}

// Draw a botanical cluster: asymmetrical pointy leaf, dark contour, shaded body,
// sunward highlight and single-pixel central veins. The same leaf grammar
// keeps the crops coherent, while crop-specific branching keeps them distinct.
function leaf(p:Pixels,base:P,tip:P,width:number,body=green,highlight=light){
  const dx=tip[0]-base[0],dy=tip[1]-base[1],n=Math.hypot(dx,dy);
  if(n<2)return;
  const px=-dy/n,py=dx/n;
  const at=(t:number,w:number):P=>[base[0]+dx*t+px*w,base[1]+dy*t+py*w];
  p.poly([base,at(.30,-width*.66),at(.55,-width),at(.78,-width*.52),tip,at(.77,width*.56),at(.49,width),at(.22,width*.5)],ink);
  p.poly([at(.13,0),at(.32,-width*.45),at(.55,-width*.73),at(.79,-width*.3),at(.91,0),at(.72,width*.38),at(.48,width*.69),at(.25,width*.32)],body);
  p.poly([at(.17,-.2),at(.37,-width*.43),at(.55,-width*.68),at(.78,-width*.27),at(.92,0),at(.54,0)],highlight);
  p.line(at(.16,0),at(.85,0),dark);
  if(n>=8&&width>=2.8){
    p.line(at(.46,0),at(.6,width*.55),dark);
    p.line(at(.56,0),at(.70,-width*.42),light);
  }
}
function stem(p:Pixels,base:P,tip:P,strong=false){
  p.line(base,tip,ink,strong?3:2);
  p.line([base[0]-1,base[1]],tip,strong?dark:green,strong?2:1);
}
function blossom(p:Pixels,x:number,y:number,r:number,color=0xf8d678){
  p.oval(x,y,r,r,ink);
  p.box(x-r+1,y-1,r*2-1,3,color);p.box(x-1,y-r+1,3,r*2-1,color);
  p.pixel(x-1,y-1,0xffefad);p.pixel(x,y,0xc5873b);
}
function fruit(p:Pixels,x:number,y:number,r:number,base:number,highlight:number,shade:number){
  p.oval(x,y,r,r,warmInk);
  p.oval(x,y,r-1,r-1,shade);
  p.oval(x-.4,y-.7,r-1.4,r-1.4,base);
  if(r>=3){p.box(x-r+2,y-r+2,2,2,highlight);p.pixel(x-r+3,y-r+2,highlight);}
}
function shadow(p:Pixels,w:number){p.oval(16,31,w,3,0x43382a,.28);}
function seedlings(p:Pixels,crop:CropId,frame:CropArtFrame){
  // Roots and dry kernels remain on the original soil. Watering introduces
  // a brighter shell and a tiny germinating shoot, not a gameplay growth change.
  const wet=frame>0;
  const seedColor:Record<CropId,number>={turnip:0xb78a58,carrot:0xcca563,potato:0xcfa76b,tomato:0xeac77a,pumpkin:0xf4da9b};
  const body=seedColor[crop];
  shadow(p,6);
  if(crop==='potato'){
    for(const [x,y] of [[12,29],[19,30]]){fruit(p,x!,y!,3,body,0xffdda0,0xa67447);p.pixel(x!,y!,0x735642);}
  }else if(crop==='pumpkin'){
    for(const [x,y] of [[12,28],[19,30]]){p.poly([[x!-3,y!],[x!,y!-3],[x!+3,y!-2],[x!+2,y!+2],[x!-1,y!+3]],warmInk);p.poly([[x!-2,y!],[x!,y!-2],[x!+2,y!-1],[x!+1,y!+2],[x!-1,y!+2]],body);}
  }else if(crop==='carrot'){
    p.line([12,29],[15,27],warmInk,2);p.line([12,28],[14,27],body);
    p.line([18,31],[20,28],warmInk,2);p.line([18,30],[20,28],body);
  }else{
    for(const [x,y] of [[12,29],[18,28],[20,31]]){p.oval(x!,y!,2,1.6,warmInk);p.pixel(x!-1,y!,body);p.pixel(x!,y!-1,0xf8dda6);}
  }
  if(wet){
    p.pixel(11,31,0x94b6ab);p.pixel(20,28,0xb9d6bf);
    p.line([16,29],[16,frame===2?23:26],dark,2);
    if(frame===2){
      leaf(p,[16,25],[12,22],2,light,lime);
      leaf(p,[16,24],[20,21],2,light,lime);
    }else p.pixel(16,26,lime);
  }
}
function turnip(p:Pixels,frame:CropArtFrame){
  const f=frame/10,scale=.31+.69*f;
  const a=(x:number,y:number):P=>[16+(x-16)*scale,28+(y-28)*scale];
  shadow(p,5+Math.floor(6*f));
  // Rounded purple shoulders emerge first, followed by a cream tapered root.
  if(frame>=6){
    const s=Math.min(1,(frame-4)/6),w=3+Math.round(5*s),h=3+Math.round(5*s);
    p.oval(16,28,w,h,0x664963);
    p.oval(16,28,w-1,h-1,0xf1e4bb);
    p.oval(16,25,w-1,Math.max(2,h*.45),0xb46b94);
    p.oval(14,24,w*.55,Math.max(1,h*.28),0xda92b3);
    p.box(12,28,2,Math.max(1,h-2),0xfff2d1);
    p.line([16,28+h-1],[16,29+h],0xc5ad8a);
    if(frame===10){p.pixel(15,35,0xc5ad8a);p.pixel(16,35,0xf3dfb4);}
  }
  const base=a(16,25);
  for(const [x,y,w] of [[5,16,4.1],[11,8,4.4],[21,9,4.1],[27,17,4.5],[14,5,3.4],[18,14,3.6]] as const){
    if(frame<5&&x===14||frame<7&&x===18)continue;
    const tip=a(x,y);
    stem(p,base,tip);
    leaf(p,base,tip,Math.max(1.4,w*scale),frame>=7?green:0x64a54d,light);
  }
}
function carrot(p:Pixels,frame:CropArtFrame){
  const f=frame/10,scale=.27+.73*f;
  const a=(x:number,y:number):P=>[16+(x-16)*scale,27+(y-27)*scale];
  shadow(p,4+Math.floor(5*f));
  if(frame>=6){
    const w=2+Math.floor((frame-6)*1.4),h=3+Math.floor((frame-6)*2);
    p.poly([[16-w,26],[16+w,26],[16+w-1,27+h*.40],[17,27+h],[14,27+h*.78],[16-w+1,27+h*.4]],0x814724);
    p.poly([[17-w,27],[15+w,27],[15+w-1,29],[16,27+h],[14,27+h*.7]],0xe78939);
    p.line([17-w,27],[15,27+h*.72],0xffbf60,2);
    if(frame>=8){p.box(16,29,Math.max(1,w-2),1,0xc26528);p.box(14,32,3,1,0xb55e2c);}
  }
  // Fern-like carrot fronds: small toothed leaflets on upright branching ribs.
  const fronds=[[7,9],[11,4],[16,2],[21,5],[26,12]] as const;
  for(const [i,[x,y]] of fronds.entries()){
    if(frame<=4&&(i===0||i===4))continue;
    const base=a(16,25),tip=a(x,y);stem(p,base,tip);
    const n=frame<5?2:frame<8?3:4;
    for(let j=1;j<=n;j++){
      const t=.27+j*.57/n,px=16+(x-16)*t,py=25+(y-25)*t;
      for(const side of [-1,1])leaf(p,a(px,py),a(px+side*(4-j*.45),py-4+j*.4),Math.max(1,1.5*scale),green,light);
    }
    leaf(p,a(x-(x-16)*.23,y+(25-y)*.23),tip,Math.max(1,1.8*scale),light,lime);
  }
}
function potato(p:Pixels,frame:CropArtFrame){
  const f=frame/10,scale=.29+.71*f;
  const a=(x:number,y:number):P=>[16+(x-16)*scale,28+(y-28)*scale];
  shadow(p,5+Math.floor(7*f));
  if(frame>=7){
    for(const [i,[x,y,r]] of ([[10,30,4],[21,31,4],[16,33,3]] as const).entries()){
      if(i===2&&frame<10)continue;
      const radius=Math.max(2,r*(.60+.4*f));
      fruit(p,x,y,Math.round(radius),0xc89955,0xf5d59a,0xa47242);p.pixel(x+1,y,0x875938);p.pixel(x-1,y+1,0x9f7045);
    }
  }
  // Broad compound leaves; the flowering potato has small lavender blooms.
  for(const [x,y] of [[11,11],[20,9],[16,5]] as const){
    if(frame<5&&x===16)continue;
    stem(p,a(16,28),a(x,y),frame>=8);
    for(const [t,side] of [[.38,-1],[.55,1],[.72,-1],[.83,1]] as const){
      const bx=16+(x-16)*t,by=28+(y-28)*t;
      leaf(p,a(bx,by),a(bx+side*7,by-3),Math.max(1.3,3.5*scale),0x4e9550,0x80ba65);
    }
    leaf(p,a(x, y+4),a(x,y-3),Math.max(1.5,3.4*scale),green,light);
  }
  if(frame>=7){blossom(p,Math.round(a(9,10)[0]),Math.round(a(9,10)[1]),2,0xd9b2da);if(frame>=9)blossom(p,21,10,2,0xdab6d9);}
}
function tomato(p:Pixels,frame:CropArtFrame){
  const f=frame/10,scale=.25+.75*f;
  const a=(x:number,y:number):P=>[16+(x-16)*scale,29+(y-29)*scale];
  shadow(p,5+Math.floor(6*f));
  if(frame>=6){
    // Thin support stake behind the foliage, with ties among leafy branches.
    const top=a(18,3);p.line([18,30],top,0x79563d,2);p.line([17,29],[top[0]-1,top[1]],0xba8f55);
    p.box(15,19,5,1,0xd6b275);
  }
  stem(p,a(15,29),a(15,4),frame>=7);
  for(const [x,y,side] of [[6,22,-1],[25,19,1],[7,13,-1],[23,8,1],[12,5,-1]] as const){
    if(frame<5&&y<13)continue;
    const tip=a(x,y),base=a(15,y+3);stem(p,base,tip);
    leaf(p,base,tip,Math.max(1.4,3.5*scale),green,light);
    leaf(p,base,a(x-side*2,y-4),Math.max(1.3,2.6*scale),0x3f8544,0x71af58);
  }
  if(frame>=6){
    if(frame<=7){blossom(p,Math.round(a(8,15)[0]),Math.round(a(8,15)[1]),2);blossom(p,Math.round(a(22,13)[0]),Math.round(a(22,13)[1]),2);}
    else{
      const ready=frame===10;
      const colors=ready?[0xd94d35,0xffa66b,0xa9382b]:frame===9?[0xcc933d,0xf3c56c,0x929143]:[0x84a54b,0xccdb80,0x5a7739];
      const clusters=[[9,21],[22,14],[18,26]];
      for(const [i,[x,y]] of clusters.entries()){
        if(i===2&&frame<9)continue;
        const [cx,cy]=a(x!,y!),r=ready?5:frame===9?4:3;
        p.line(a(15,y!-5),[cx,cy-r+1],dark);
        fruit(p,Math.round(cx),Math.round(cy),r,colors[0]!,colors[1]!,colors[2]!);
        p.box(Math.round(cx)-2,Math.round(cy)-r,4,1,dark);
        p.pixel(Math.round(cx),Math.round(cy)-r+1,light);
      }
    }
  }
}
function pumpkin(p:Pixels,frame:CropArtFrame){
  const f=frame/10,scale=.31+.69*f;
  const a=(x:number,y:number):P=>[16+(x-16)*scale,29+(y-29)*scale];
  shadow(p,5+Math.floor(8*f));
  // Trailing vines with lobed heart foliage, spreading at ground level.
  function lobed(base:P,tip:P,w:number){
    const dx=tip[0]-base[0],dy=tip[1]-base[1],n=Math.max(1,Math.hypot(dx,dy));
    const pos=(t:number,s:number):P=>[base[0]+dx*t-dy/n*s,base[1]+dy*t+dx/n*s];
    p.poly([base,pos(.18,-w*.8),pos(.51,-w),pos(.62,-w*.6),pos(.85,-w*.7),tip,pos(.86,w*.65),pos(.64,w*.51),pos(.50,w),pos(.18,w*.8)],ink);
    p.poly([pos(.11,0),pos(.25,-w*.55),pos(.51,-w*.79),pos(.64,-w*.4),pos(.84,-w*.42),pos(.93,0),pos(.84,w*.43),pos(.61,w*.4),pos(.50,w*.73),pos(.22,w*.54)],green);
    p.poly([pos(.17,0),pos(.27,-w*.55),pos(.51,-w*.74),pos(.65,-w*.35),pos(.9,-w*.08)],light);p.line(pos(.1,0),pos(.9,0),dark);
    if(w>3){p.line(pos(.4,0),pos(.56,-w*.58),lime);p.line(pos(.50,0),pos(.58,w*.57),light);}
  }
  for(const [x,y,w] of [[4,20,5],[12,14,5],[24,17,5.5],[27,24,4.5],[7,27,4]] as const){
    if(frame<5&&(x===27||x===7))continue;
    const base=a(16,28),tip=a(x,y);stem(p,base,tip);lobed(base,tip,Math.max(1.7,w*scale));
  }
  if(frame===6||frame===7){const [x,y]=a(8,23);blossom(p,Math.round(x),Math.round(y),frame===6?3:4,0xf3bb4e);}
  if(frame>=8){
    const ready=frame===10,r=ready?11:frame===9?8:5,cx=17,cy=28;
    const shade=ready?0xaf5429:frame===9?0x9b8539:0x496f3e;
    const mid=ready?0xe78730:frame===9?0xd7a14a:0x719b4b;
    const bright=ready?0xffb449:frame===9?0xf4cb78:0xa3c76c;
    p.oval(cx,cy,r,r*.68,warmInk);
    for(const side of [-1,1]){p.oval(cx+side*r*.35,cy,r*.56,r*.61,shade);p.oval(cx+side*r*.33,cy-1,r*.44,r*.53,mid);}
    p.oval(cx,cy,r*.48,r*.66,shade);p.oval(cx,cy-1,r*.34,r*.59,mid);
    p.box(cx-2,cy-Math.floor(r*.48),2,Math.max(2,Math.floor(r*.48)),bright);
    p.pixel(cx-r+3,cy-2,bright);
    p.line([cx,cy-r*.62],[cx-1,cy-r*.62-4],0x3d5830,2);
    p.pixel(cx-1,Math.round(cy-r*.62-4),light);
  }
}
const cache=new Map<string, readonly CropArtRun[]>();
/** Immutable geometry cached per original crop/frame. No timers, game state or requests here. */
export function cropArtwork(crop:CropId,frame:CropArtFrame):readonly CropArtRun[]{
  const key=crop+':'+frame,old=cache.get(key);if(old)return old;
  const p=new Pixels();
  if(frame<=2)seedlings(p,crop,frame);
  else if(crop==='carrot')carrot(p,frame);
  else if(crop==='potato')potato(p,frame);
  else if(crop==='tomato')tomato(p,frame);
  else if(crop==='pumpkin')pumpkin(p,frame);
  else turnip(p,frame);
  const runs=p.runs();cache.set(key,runs);return runs;
}

const svgCache=new Map<string,string>();
/** Matching DOM thumbnail (for read-only views); reuse the same original pixels. */
export function cropArtSvgUri(crop:CropId,frame:CropArtFrame):string {
  const key=crop+':'+frame,existing=svgCache.get(key);if(existing)return existing;
  const rects=cropArtwork(crop,frame).map(run=>`<rect x="${run.x}" y="${run.y}" width="${run.w}" height="1" fill="#${run.color.toString(16).padStart(6,'0')}" opacity="${run.alpha.toFixed(2)}"/>`).join('');
  const uri='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CROP_ART_WIDTH} ${CROP_ART_HEIGHT}" shape-rendering="crispEdges">${rects}</svg>`);
  svgCache.set(key,uri);return uri;
}
