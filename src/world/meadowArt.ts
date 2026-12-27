import Phaser from 'phaser';
import { MAP_HEIGHT as H, MAP_WIDTH as W } from './topDown';

export function seeded(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
type C=CanvasRenderingContext2D;
function box(c:C,x:number,y:number,w:number,h:number,color:string){
  c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
}
function ellipse(c:C,x:number,y:number,rx:number,ry:number,color:string){
  // Stepped edges, rather than vector antialiasing; the same pixel grid as the cottages.
  for(let dy=-Math.floor(ry);dy<=ry;dy++){
    const a=Math.floor(rx*Math.sqrt(Math.max(0,1-(dy/ry)**2)));
    box(c,x-a,y+dy,a*2+1,1,color);
  }
}
function leaf(c:C,x:number,y:number,scale:number,color:string,highlight:string){
  box(c,x,y-3*scale,2*scale,5*scale,color);
  box(c,x-2*scale,y-4*scale,2*scale,3*scale,color);
  box(c,x+2*scale,y-5*scale,2*scale,4*scale,highlight);
  box(c,x-3*scale,y-5*scale,scale,2*scale,highlight);
}
function flower(c:C,x:number,y:number,color:string,scale=1){
  box(c,x,y-5*scale,scale,5*scale,'#38674b');
  box(c,x-scale*2,y-3*scale,2*scale,scale,'#62984e');
  box(c,x+scale,y-4*scale,2*scale,scale,'#9cb45c');
  box(c,x-scale*2,y-7*scale,5*scale,3*scale,color);
  box(c,x-scale,y-8*scale,3*scale,5*scale,color);
  box(c,x,y-7*scale,scale,scale,'#f7d47f');
}
const grass=['#618b51','#6e9855','#7ca059','#87aa5c','#91b365','#9cb96d'];
const earth=['#977056','#a17b5c','#ab8462','#b28c68'];
const path=['#b98f65','#c6a076','#d0ad82','#d6b58b','#dfbf96'];

export function paintTerrain(scene:Phaser.Scene,road:(x:number,y:number)=>boolean,bed:(x:number,y:number)=>boolean,pens:readonly {left:number;top:number;bottom:number}[]){
  const key='farm-ground-v3';
  if(scene.textures.exists(key))return key;
  const texture=scene.textures.createCanvas(key,W,H)!,c=texture.context,rand=seeded(1217);
  const isRoad=(x:number,y:number)=>road(x>>5,y>>5)&&!bed(x>>5,y>>5);
  const isBed=(x:number,y:number)=>bed(x>>5,y>>5);
  const inPen=(x:number,y:number)=>pens.find(p=>x>=p.left*32&&x<(p.left+16)*32&&y>=p.top*32&&y<=p.bottom*32);
  // The meadow's broad tonal masses underlie its finer clustered texture.
  for(let y=0;y<H;y+=4)for(let x=0;x<W;x+=4){
    if(isBed(x,y))continue;
    const wave=Math.sin(x/137-y/98)+Math.sin(x/83+y/171)+Math.sin((x+y)/48)*.35;
    const edge=Math.min(x,W-x,y,H-y),p=inPen(x,y);
    const idx=Math.max(0,Math.min(5,Math.floor(2.4+wave*.95+rand()*.8-(edge<100?1.6*(1-edge/100):0))));
    box(c,x,y,4,4,p?['#95ab66','#9bad69','#a2b26d'][Math.floor(rand()*3)]!:grass[idx]!);
    if(rand()<.19)box(c,x+Math.floor(rand()*3),y+1,1+Math.floor(rand()*3),1,idx<2?'#a4ba74':'#678e50');
  }
  // Individual plot squares stay in precisely their old addresses, with a
  // dark furrow/ochre edge silhouette and a clear 2px boundary.
  for(let row=0;row<H/32;row++)for(let col=0;col<W/32;col++){
    if(!bed(col,row))continue;
    const x=col*32,y=row*32;
    const base=earth[Math.floor(rand()*earth.length)]!;
    box(c,x,y,32,32,'#77583f');box(c,x+1,y+1,30,30,base);
    // Rounded crumbly loam clods, rather than a repeated wooden-plank pattern.
    for(let dy=3;dy<30;dy+=7){
      for(let xx=2;xx<29;){
        const width=Math.min(29-xx,3+Math.floor(rand()*7)),offset=rand()<.4?1:0;
        box(c,x+xx,y+dy+offset,width,2,'#805e47');
        box(c,x+xx+1,y+dy+2+offset,Math.max(1,width-1),1,'#bd9167');
        xx+=width+1+Math.floor(rand()*2);
      }
    }
    for(let i=0;i<34;i++){
      const xx=x+2+Math.floor(rand()*28),yy=y+2+Math.floor(rand()*28);
      box(c,xx,yy,1+Math.floor(rand()*3),1,rand()<.6?'#8b674e':'#c39b75');
    }
  }
  // Walkways use irregular sandstone slabs and soft grassy edges, on the
  // exact existing road mask. No road/crop/pen addresses are altered.
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){
    if(!isRoad(x,y))continue;
    let edge=14;
    for(const d of [2,4,6,10,14])if(!isRoad(x+d,y)||!isRoad(x-d,y)||!isRoad(x,y+d)||!isRoad(x,y-d)){edge=d;break;}
    const uu=(x+Math.floor(y/14)%2*12)%26,vv=y%14;
    const block=(Math.sin(Math.floor((x+Math.floor(y/14)%2*12)/26)*73+Math.floor(y/14)*13)+1)/2;
    const rim=edge<=4,grout=uu<2||vv<2;
    const color=rim?(edge===2?'#9f8f5b':'#b79a67'):grout?'#aa8865':vv<4?'#e4c69d':vv>=12?'#bd9772':path[Math.floor(block*path.length)]!;
    box(c,x,y,2,2,color);
    if(!rim&&!grout&&rand()<.047)box(c,x,y,2,1,'#b89873');
  }
  // Low herb/flower clusters leave visual breathing room around all walkways.
  for(let i=0;i<18800;i++){
    const x=Math.floor(rand()*W),y=Math.floor(rand()*H);
    if(isRoad(x,y)||isBed(x,y)||inPen(x,y)||isRoad(x-5,y)||isBed(x+5,y)||isBed(x,y-7))continue;
    const density=Math.sin(x/45+y/70)+Math.sin(x/131-y/84);
    if(density+rand()<.75)continue;
    leaf(c,x,y,rand()<.15?2:1,'#4a814c','#b4c77b');
    if(rand()<.15)flower(c,x,y,['#efc775','#e9a2ae','#f1ebba','#afaedc'][Math.floor(rand()*4)]!);
  }
  // Fine grass verges, pebbles and low stone clusters. No new colliders.
  for(let i=0;i<1700;i++){
    const x=Math.floor(rand()*W),y=Math.floor(rand()*H);
    if(isRoad(x,y)||isBed(x,y)||inPen(x,y))continue;
    if(!isRoad(x-8,y)&&!isRoad(x+8,y)&&!isRoad(x,y-8)&&!isRoad(x,y+8))continue;
    if(rand()<.55)leaf(c,x,y,2,'#4a7948','#b1c879');
    else {
      ellipse(c,x,y,5,2,'#557451');ellipse(c,x-1,y-2,3,2,'#b4a88c');box(c,x-2,y-4,3,1,'#d6c9a9');
    }
  }
  texture.refresh();return key;
}

// Sculpted canopy lobes. Every tree reuses one of a handful of baked textures.
export function treeArt(scene:Phaser.Scene,x:number,y:number,fruit:boolean){
  const variant=Math.abs(x*7+y*13)%7,key='meadow-tree-v3-'+variant+'-'+fruit;
  if(!scene.textures.exists(key)){
    const tex=scene.textures.createCanvas(key,82,94)!,c=tex.context,rand=seeded(120+variant);
    const scheme=variant%3;
    const P=scheme===0?['#315545','#396e4c','#507f4c','#71994f','#99b460','#b7cb77']:
      scheme===1?['#385842','#507049','#688647','#90a950','#b6c565','#d4d687']:
      ['#2b5350','#376d5a','#51886a','#70a074','#90b783','#aecb8d'];
    ellipse(c,43,84,34,8,'#294c35aa');ellipse(c,40,83,25,5,'#294b36aa');
    box(c,36,43,12,39,'#4b382e');box(c,38,43,7,37,'#866143');
    box(c,38,55,3,22,'#b48a58');box(c,44,63,2,13,'#644833');
    for(let i=0;i<5;i++){box(c,37-i*2,72+i*2,4,3,'#5a4836');box(c,46+i*2,72+i*2,4,2,'#5a4836');}
    const lobes=[[24,49,18,19],[59,45,17,20],[39,55,25,18],[20,32,17,17],[60,27,17,18],[38,22,21,20],[43,39,20,18]];
    for(let j=0;j<lobes.length;j++){
      const [a,b,rx,ry]=lobes[j]!;
      const cx=a!+(variant%3-1)*2,cy=b!+(variant%2?1:-1);
      ellipse(c,cx,cy,rx!,ry!,P[0]!);ellipse(c,cx-1,cy-2,rx!-2,ry!-2,P[1]!);
      ellipse(c,cx-3,cy-5,rx!-4,ry!-4,P[2]!);
      ellipse(c,cx-5,cy-8,rx!-7,ry!-6,P[3]!);
      for(let i=0;i<18;i++){
        const angle=rand()*6.28,r=Math.sqrt(rand())*.78,px=cx+Math.cos(angle)*rx!*r,py=cy+Math.sin(angle)*ry!*r;
        const tone=py<cy-5?P[4]:P[3];ellipse(c,px,py,3+Math.floor(rand()*3),2+Math.floor(rand()*2),tone!);
        if(py<cy-5&&rand()<.65)box(c,px-2,py-2,3,1,P[5]!);
      }
    }
    if(fruit)for(const [fx,fy] of [[17,35],[28,52],[48,32],[60,46],[39,58],[54,20]]){
      box(c,fx-1,fy-3,2,3,'#6a5736');ellipse(c,fx,fy,3,3,'#985345');ellipse(c,fx-1,fy-1,2,2,'#dc9061');box(c,fx-1,fy-2,1,1,'#ffe1a3');
    }
    tex.refresh();
  }
  scene.add.image(x,y+18,key).setOrigin(.5,82/94).setScale(1.44+variant*.085).setDepth(y+18);
}
export function shrubArt(scene:Phaser.Scene,x:number,y:number){
  const variant=Math.abs(Math.floor(x+y))%3,key='hedge-v3-'+variant;
  if(!scene.textures.exists(key)){
    const tex=scene.textures.createCanvas(key,56,38)!,c=tex.context,rand=seeded(224+variant);
    ellipse(c,28,30,26,6,'#37533980');
    for(const [a,b,r] of [[15,23,12],[38,21,15],[27,16,16]]){
      ellipse(c,a,b,r,11,'#365a43');ellipse(c,a-1,b-2,r-2,9,'#648b50');ellipse(c,a-3,b-5,r-4,5,'#90ab5e');
    }
    for(let i=0;i<15;i++){const a=14+rand()*29,b=10+rand()*15;box(c,a,b,3,2,'#acc374');if(i%4===0)flower(c,a,b+3,variant===0?'#f4b48f':variant===1?'#e7d486':'#c8a4d2');}
    tex.refresh();
  }
  scene.add.image(x,y+10,key).setOrigin(.5,30/38).setDepth(y+10);
}
/** Pond scene art is offset from the old exact collision rows, never from save data.
 * Fishing's server-side ellipse remains centered on (1184,592). */
export function pondBanks(){
  const banks:{x:number;y:number;width:number;height:number}[]=[];
  for(let y=-136;y<=136;y+=4){
    const half=Math.round(182*Math.sqrt(1-(y/140)**2)+13*Math.sin(y/23));
    const x=1184+Math.round(17*Math.sin(y/38));
    banks.push({x:x-half,y:592+y,width:half*2,height:4});
  }
  return banks;
}
export function pondArt(scene:Phaser.Scene){
  const banks=pondBanks(),key='pond-art-v3',ox=948,oy=418;
  if(!scene.textures.exists(key)){
    const t=scene.textures.createCanvas(key,472,364)!,c=t.context,rand=seeded(209);
    // Layered public shore: grassy transition, golden gravel, sandstone bank,
    // shallow turquoise shelf, deeper mirrored blue-green water.
    const palette=['#78934e','#8ea05e','#beab79','#d5b88b','#9f8664','#839d8b','#72b8ad','#51999e','#427f8e','#316779','#2e5d73'];
    for(let y=-166;y<=166;y+=2){
      const yy=Math.min(136,Math.max(-136,Math.round(y/4)*4));
      const source=banks[(yy+136)/4]!;
      const cx=source.x+source.width*.5-ox,cy=592+y-oy;
      const h=Math.max(0,source.width/2- Math.max(0,Math.abs(y)-136)*1.1);
      const margin=Math.min(26,Math.max(0,Math.round(25*Math.sqrt(Math.max(0,1-(y/168)**2)))));
      if(Math.abs(y)>140&&h<0)continue;
      for(let x=Math.floor(cx-h-margin);x<cx+h+margin;x+=2){
        const d=Math.min(h-Math.abs(x-cx),140-Math.abs(y));
        if(d< -margin)continue;
        const band=d< -18?0:d< -11?1:d< -5?2:d<2?3:d<7?4:d<12?5:d<19?6:d<30?7:d<51?8:d<84?9:10;
        box(c,x,cy,2,2,palette[band]!);
        if(rand()<.045)box(c,x,cy,2,1,band<5?'#e3c89b':band<8?'#a5d7c5':'#548c9b');
      }
    }
    // Subtle shoreline pebbles and lilies: stay within old water/bank art.
    for(let i=0;i<76;i++){
      const a=i*2.39996,r=0.82+rand()*.11,x=236+Math.cos(a)*178*r,y=174+Math.sin(a)*132*r;
      ellipse(c,x,y,4+Math.floor(rand()*4),2,'#597e77');
      if(i%3===0){ellipse(c,x-1,y-2,4,2,'#b1b19a');box(c,x-3,y-4,3,1,'#efe1bb');}
      if(i%5===0){
        const lx=236+Math.cos(a)*139,ly=174+Math.sin(a)*96;
        ellipse(c,lx,ly,9,5,'#28674f');ellipse(c,lx-1,ly-2,8,4,'#7da960');
        box(c,lx+2,ly-2,5,2,'#478b79');box(c,lx-3,ly-5,6,2,'#aac27a');
        if(i%10===0){flower(c,lx,ly,'#e9a9be',1);box(c,lx-1,ly-8,3,1,'#ffe3b4');}
      }
    }
    for(let i=0;i<115;i++){
      const a=rand()*6.28,r=Math.sqrt(rand())*.72,x=236+Math.cos(a)*177*r,y=174+Math.sin(a)*130*r;
      box(c,x,y,4+Math.floor(rand()*16),1,'#8cc3c455');
      if(i%3===0)box(c,x+3,y+2,3+Math.floor(rand()*8),1,'#b5dfd644');
    }
    for(const a of [-2.55,-1.9,-.8,-.2,.68,2.75]){
      const x=236+Math.cos(a)*177,y=174+Math.sin(a)*130;
      ellipse(c,x,y,15,5,'#406a4f');
      for(let i=0;i<11;i++){
        const px=x+(rand()-.5)*24,py=y+(rand()-.5)*7,h=8+Math.floor(rand()*12);
        box(c,px,py-h,2,h,'#4e7650');box(c,px-1,py-h+1,2,3,'#789953');box(c,px-1,py-h-4,3,5,'#946243');
      }
    }
    // Dry landing is just south of the water collision. Its geometry
    // deliberately sits on the accessible, already-valid fishing ring.
    for(let y=317;y<346;y+=5)for(let x=188;x<284;x+=12){
      box(c,x,y,12,5,'#72543e');box(c,x+1,y+1,10,3,y%10?'#c39c69':'#d1ad78');box(c,x+2,y+1,8,1,'#e0bd87');
    }
    box(c,188,317,96,2,'#8f6948');box(c,188,344,96,3,'#8f6948');
    for(const x of [188,279]){box(c,x,318,5,27,'#684b37');box(c,x+1,318,3,26,'#d0ad77');}
    t.refresh();
  }
  scene.add.image(ox,oy,key).setOrigin(0).setDepth(0);
  return banks;
}

// Raised tilled/wet soil, two cached textures used by all plot views.
export function tilledArt(scene:Phaser.Scene,wet:boolean){
  const key='plot-soil-v3-'+wet;
  if(!scene.textures.exists(key)){
    const t=scene.textures.createCanvas(key,32,32)!,c=t.context,rand=seeded(wet?76:75);
    box(c,2,2,28,28,wet?'#394f53':'#5f483a');
    box(c,3,3,26,26,wet?'#48626a':'#916749');box(c,3,3,26,2,wet?'#799299':'#c59b70');box(c,3,28,26,1,wet?'#31474c':'#533c2f');
    for(let y=6;y<27;y+=5){
      box(c,5,y,22,2,wet?'#354c54':'#77543e');box(c,6,y+2,20,1,wet?'#627c80':'#ba8b60');
      for(let i=0;i<3;i++)box(c,6+rand()*19,y+3,1+rand()*2,1,wet?'#7a9695':'#a77750');
    }
    t.refresh();
  }
  return key;
}
