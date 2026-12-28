import Phaser from 'phaser';
import {POND,pondBanks,pondShoreDistance,pondSpan,pondWater} from './pondGeometry';
import { MAP_HEIGHT as H, MAP_WIDTH as W, MAP_NORTH_DECOR } from './topDown';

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
const earth=['#93816a','#98866e','#907e67','#96836b'];
const path=['#b98f65','#c6a076','#d0ad82','#d6b58b','#dfbf96'];

export function paintTerrain(scene:Phaser.Scene,road:(x:number,y:number)=>boolean,bed:(x:number,y:number)=>boolean,pens:readonly {left:number;top:number;bottom:number}[]){
  const key='farm-ground-v5';
  if(scene.textures.exists(key))return key;
  const texture=scene.textures.createCanvas(key,W,H)!,c=texture.context,rand=seeded(1217);
  const isRoad=(x:number,y:number)=>road(x>>5,y>>5)&&!bed(x>>5,y>>5);
  const isBed=(x:number,y:number)=>bed(x>>5,y>>5);
  const inPen=(x:number,y:number)=>pens.find(p=>x>=p.left*32&&x<(p.left+16)*32&&y>=p.top*32&&y<=p.bottom*32);
  // The meadow's broad tonal masses underlie its finer clustered texture.
  for(let y=0;y<H;y+=4)for(let x=0;x<W;x+=4){
    // Soft grass remains underneath the irregular corners of each planting bed.
    if(isBed(x,y)){box(c,x,y,4,4,'#87aa5c');continue;}
    const wave=Math.sin(x/137-y/98)+Math.sin(x/83+y/171)+Math.sin((x+y)/48)*.35;
    const edge=Math.min(x,W-x,y,H-y),p=inPen(x,y);
    const idx=Math.max(0,Math.min(5,Math.floor(2.4+wave*.95+rand()*.8-(edge<100?1.6*(1-edge/100):0))));
    box(c,x,y,4,4,p?['#95ab66','#9bad69','#a2b26d'][Math.floor(rand()*3)]!:grass[idx]!);
    if(rand()<.19)box(c,x+Math.floor(rand()*3),y+1,1+Math.floor(rand()*3),1,idx<2?'#a4ba74':'#678e50');
  }
  // Natural low-contrast soil cells: the connected bed edge is earthy and
  // irregular, while the 1–2px soft gaps still show exactly where to plant.
  for(let row=0;row<H/32;row++)for(let col=0;col<W/32;col++){
    if(!bed(col,row))continue;
    const x=col*32,y=row*32;
    const local=seeded((col+1)*15731^(row+1)*789221);
    const base=earth[Math.floor(local()*earth.length)]!;
    const edgeL=!bed(col-1,row),edgeR=!bed(col+1,row),edgeT=!bed(col,row-1),edgeB=!bed(col,row+1);
    // Continuous outer bed; round its exposed corners but never its interior seams.
    for(let yy=0;yy<32;yy++){
      if((edgeT&&yy===0)||(edgeB&&yy===31))continue;
      const topCorner=edgeT&&yy<4?4-yy:0,bottomCorner=edgeB&&yy>27?yy-27:0;
      const corner=Math.max(topCorner,bottomCorner);
      const left=edgeL?1+corner:0,right=edgeR?1+corner:0;
      box(c,x+left,y+yy,32-left-right,1,'#81775d');
      const insetL=edgeL?left+1:0,insetR=edgeR?right+1:0;
      if(!(edgeT&&yy<2)&&!(edgeB&&yy>29))box(c,x+insetL,y+yy,32-insetL-insetR,1,'#a09378');
    }
    // A subtle naturally shaped patch with no brick-like hard border/highlight.
    for(let yy=3;yy<=28;yy++){
      const taper=yy===3||yy===28?3:yy===4||yy===27?1:0;
      const l=2+taper+(local()<.20?1:0),r=2+taper+(local()<.20?1:0);
      box(c,x+l,y+yy,32-l-r,1,base);
    }
    for(let i=0;i<47;i++){
      const xx=x+4+Math.floor(local()*24),yy=y+5+Math.floor(local()*22);
      const tone=local();
      box(c,xx,yy,tone>.85?2:1,1,tone<.44?'#87765f':tone<.80?'#a28e73':'#ad9a7e');
    }
    for(let i=0;i<3;i++){
      const xx=x+6+Math.floor(local()*20),yy=y+6+Math.floor(local()*20);
      box(c,xx,yy,2,1,'#80715c');box(c,xx,yy-1,1,1,'#ac9a80');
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

// Draw a cached continuation of the meadow above the original map origin.
// The old y=0 ground and all playable geometry stay exactly as before.
export function paintNorthernMeadow(scene:Phaser.Scene){
  const key='north-meadow-v1';if(scene.textures.exists(key))return key;
  const t=scene.textures.createCanvas(key,W,MAP_NORTH_DECOR)!,c=t.context,rand=seeded(3317);
  for(let y=0;y<MAP_NORTH_DECOR;y+=4)for(let x=0;x<W;x+=4){
    const wy=y-MAP_NORTH_DECOR,wave=Math.sin(x/137-wy/98)+Math.sin(x/83+wy/171)+Math.sin((x+wy)/48)*.35;
    const edge=Math.min(x,W-x,y,MAP_NORTH_DECOR-y);
    const idx=Math.max(0,Math.min(5,Math.floor(2.4+wave*.95+rand()*.8-(edge<100?1.6*(1-edge/100):0))));
    box(c,x,y,4,4,grass[idx]!);if(rand()<.18)box(c,x+Math.floor(rand()*3),y+1,2,1,idx<2?'#a4ba74':'#678e50');
  }
  for(let i=0;i<3200;i++){
    const x=rand()*W,y=rand()*MAP_NORTH_DECOR,wy=y-MAP_NORTH_DECOR;
    if(Math.sin(x/45+wy/70)+Math.sin(x/131-wy/84)+rand()<.75)continue;
    leaf(c,x,y,rand()<.17?2:1,'#4a814c','#b4c77b');
    if(rand()<.17)flower(c,x,y,['#efc775','#e9a2ae','#f1ebba','#afaedc'][Math.floor(rand()*4)]!);
  }
  t.refresh();return key;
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
  scene.add.image(x,y+18,key).setOrigin(.5,82/94).setScale(1.44+variant*.085).setDepth(Math.max(0,y+18));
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
/** Baked continuous lake and a wooden bridge on the existing east-west lane. */
export function pondArt(scene:Phaser.Scene){
  const banks=pondBanks(),key='pond-art-v5',ox=972,oy=330;
  if(!scene.textures.exists(key)){
    const t=scene.textures.createCanvas(key,424,930)!,c=t.context,rand=seeded(209);
    const palette=['#78934e','#99a86b','#c1aa7b','#d5b88b','#9f8664','#839d8b','#72b8ad','#51999e','#427f8e','#316779','#2e5d73'];
    for(let y=0;y<930;y+=2)for(let x=0;x<424;x+=2){
      const wx=x+ox,wy=y+oy,d=pondShoreDistance(wx,wy);
      if(d<-16||wx<992||wx>=1376||wy<354)continue;
      const variation=Math.sin(wy/23+wx/17)*3+Math.sin(wy/67-wx/41)*4;
      const bank=d+variation;
      const band=d<0?(bank< -12?0:bank< -8?1:bank< -4?2:3):d<5?4:d<11?5:d<19+variation?6:d<30+variation?7:d<45+variation?8:d<73+variation?9:10;
      box(c,x,y,2,2,palette[band]!);
      if(rand()<.055)box(c,x,y,2,1,band<5?'#e3c89b':band<8?'#a5d7c5':'#548c9b');
    }
    // Vary the plant density with the natural coves. Reeds and pebbles grow
    // on the real banks, rather than tracing an oval around the old pond.
    for(let i=0;i<128;i++){
      const wy=382+rand()*820,span=pondSpan(wy)!;
      const west=i%2===0,side=west?1:-1,wx=(west?span[0]:span[1])+side*(4+rand()*22);
      if(!pondWater(wx,wy)||Math.abs(wy-832)<46)continue;
      const x=wx-ox,y=wy-oy;
      if(i%5===0){
        ellipse(c,x,y,9,5,'#28674f');ellipse(c,x-1,y-2,8,4,'#7da960');
        box(c,x+2,y-2,5,2,'#478b79');box(c,x-3,y-5,6,2,'#aac27a');
        if(i%10===0)flower(c,x,y,'#e9a9be',1);
      }else if(i%3===0){ellipse(c,x,y,6,2,'#597e77');box(c,x-3,y-2,4,1,'#c8cfb0');}
    }
    for(let i=0;i<240;i++){
      const wy=400+rand()*784,span=pondSpan(wy)!,wx=span[0]+(span[1]-span[0])*(.15+rand()*.7);
      if(!pondWater(wx,wy)||Math.abs(wy-832)<46)continue;
      box(c,wx-ox,wy-oy,4+Math.floor(rand()*16),1,'#8cc3c455');
      if(i%3===0)box(c,wx-ox+3,wy-oy+2,8,1,'#b5dfd644');
    }
    for(const [wy,west] of [[404,1],[478,1],[520,0],[590,1],[626,0],[692,1],[730,0],[764,0],[912,1],[938,0],[1010,1],[1052,0],[1110,1],[1160,0],[1200,1]]){
      const span=pondSpan(wy!)!,wx=west?span[0]+5:span[1]-5,x=wx-ox,y=wy!-oy;
      ellipse(c,x,y,15,5,'#406a4f');
      for(let j=0;j<8;j++){
        const px=x+(rand()-.5)*24,py=y+(rand()-.5)*7,h=8+Math.floor(rand()*12);
        box(c,px,py-h,2,h,'#4e7650');box(c,px-1,py-h+1,2,3,'#789953');box(c,px-1,py-h-4,3,5,'#946243');
      }
    }
    const bx=POND.bridgeLeft-ox,by=POND.bridgeTop-oy,bw=POND.bridgeRight-POND.bridgeLeft,bh=POND.bridgeBottom-POND.bridgeTop;
    // Under-deck shadow, pilings, rim beams and staggered plank grain.
    box(c,bx+10,by+7,bw-20,bh+8,'#224b5288');
    for(let x=bx+18;x<bx+bw-12;x+=48){
      box(c,x,by+bh-5,10,17,'#4f4338');box(c,x+2,by+bh,4,9,'#947453');
    }
    box(c,bx,by,bw,bh,'#704d38');
    for(let x=bx+1;x<bx+bw-1;x+=12){
      const width=Math.min(10,bx+bw-1-x),color=['#bf9565','#c89e6c','#d2aa76','#c59a6a'][Math.floor(rand()*4)]!;
      box(c,x,by+3,width,bh-6,color);
      box(c,x,by+3,width,2,'#e5c28b');box(c,x,by+bh-5,width,2,'#906346');
      box(c,x+2,by+12,2,18+rand()*18,'#b38661');
      box(c,x+width-2,by+38,1,16,'#e0b77c');
      box(c,x+3,by+8,2,2,'#72543e');box(c,x+3,by+bh-10,2,2,'#72543e');
    }
    for(const y of [by+1,by+bh-5]){
      box(c,bx,y,bw,5,'#654833');box(c,bx,y,bw,2,'#dcb582');
      for(let x=bx+6;x<bx+bw-4;x+=39){
        box(c,x,y-3,7,10,'#604733');box(c,x+1,y-3,5,5,'#e2bc86');box(c,x+1,y+2,5,2,'#9c754f');
      }
    }
    t.refresh();
  }
  scene.add.image(ox,oy,key).setOrigin(0).setDepth(0);
  return banks;
}

// Two cached, organic soil textures. Watered soil is moist brown, not blue.
export function tilledArt(scene:Phaser.Scene,wet:boolean){
  const key='plot-soil-v5-'+wet;
  if(!scene.textures.exists(key)){
    const t=scene.textures.createCanvas(key,32,32)!,c=t.context,rand=seeded(75);
    const base=wet?'#4b3c30':'#6b513b',edge=wet?'#392d27':'#503a2a';
    const groove=wet?'#382b23':'#4e3829',ridge=wet?'#6a5442':'#967653';
    const light=wet?'#78614e':'#a3825c',grit=wet?'#584638':'#7b6047';
    // Pixel-stepped loam mound with soft, irregular corners and shallow ridges.
    for(let y=2;y<=29;y++){
      const taper=y===2||y===29?3:y===3||y===28?1:0,l=2+taper+(rand()<.22?1:0),r=2+taper+(rand()<.22?1:0);
      box(c,l,y,32-l-r,1,edge);
      if(y>2&&y<29)box(c,l+1,y,30-l-r,1,base);
    }
    for(let r=0;r<4;r++){
      const y=6+r*6+(r%2),start=5+Math.floor(rand()*3),end=27-Math.floor(rand()*3);
      // Broken/offset furrows, rather than four continuous straight stripes.
      let yy=y;
      for(let x=start;x<end;x+=3){
        if(rand()<.23)yy=y+(rand()<.5?-1:1);
        const w=Math.min(3,end-x);
        box(c,x,yy,w,2,groove);box(c,x,yy-1,w,1,ridge);
        if(rand()<.33)box(c,x,yy-1,Math.min(2,w),1,light);
      }
    }
    for(let i=0;i<33;i++){
      const x=5+Math.floor(rand()*22),y=4+Math.floor(rand()*24);
      box(c,x,y,1,1,rand()<.6?grit:light);
    }
    t.refresh();
  }
  return key;
}
