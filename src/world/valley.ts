import type Phaser from 'phaser';
import {tileToWorld,worldToTile} from './topDown';

// Keep the original plot addresses in cloud saves and room messages.
export const plotPoint=(x:number,y:number)=>tileToWorld(x+10,y+3);
export const plotAddress=(x:number,y:number)=>worldToTile(x-320,y-96);
export function isGardenTile(col:number,row:number):boolean {
  if(!Number.isInteger(col)||!Number.isInteger(row))return false;
  const original=col>=4&&col<=16&&col!==10&&row>=10&&row<=20&&row!==13&&row!==17;
  // The western extension uses the same world origin and preserves saved eastern plot addresses.
  const west=col>=-8&&col<=2&&col!==-5&&col!==-1&&row>=9&&row<=21&&row!==15;
  return original||west;
}

export const pens={
 chicken:{left:47,top:4,bottom:14,label:'เล้าไก่'},
 pig:{left:57,top:17,bottom:27,label:'คอกหมู'},
 cow:{left:46,top:30,bottom:40,label:'คอกวัว'}
};
export function road(x:number,y:number){
  return (y>=9&&y<=10&&x>=5&&x<=46)||(x>=28&&x<=30&&y>=10&&y<=37)||
    (x>=13&&x<=28&&(y===16||y===20))||(x===20&&y>=13&&y<=23)||
    (x>=2&&x<=13&&y===18)||((x===5||x===9)&&y>=12&&y<=24)||(x===13&&y>=16&&y<=20)||
    (y>=25&&y<=26&&x>=6&&x<=44)||(x===8&&y>=10&&y<=25)||
    (x>=43&&x<=44&&y>=9&&y<=36)||Object.values(pens).some(p=>x>=43&&x<p.left&&y>=p.top+5&&y<=p.top+6);
}

type G=Phaser.GameObjects.Graphics;
export function cottage(g:G,w:number,l:number){
 const roof=[0,0xaa5635,0xc35434,0x317983,0x40548b,0x763e73][l];
 const box=(x:number,y:number,a:number,b:number,c:number)=>g.fillStyle(c).fillRect(x,y,a,b);
 const wood=0x532f29,gold=0xffcb67;
 const windowAt=(x:number,y:number)=>{
   box(x-14,y-11,28,27,wood);box(x-10,y-8,20,20,0x68bbcb);box(x-9,y-7,16,4,0xc2f4e4);
   box(x-1,y-8,3,20,wood);box(x-10,y,20,3,wood);
   box(x-17,y+14,34,5,0xad5934);
   for(let i=-12;i<=12;i+=6){box(x+i,y+10,6,5,0x528b39);box(x+i,y+8,4,4,i%4?gold:0xff8073);}
 };
 function gable(x:number,y:number,r:number){
   for(let i=0;i<r;i+=4){
     const dy=y+Math.floor(i*.72);
     box(x-i-5,dy,2*i+10,6,wood);box(x-i,dy,2*i,5,roof);
     box(x-i-2,dy,4,4,gold);box(x+i,dy,3,4,0xd99850);
   }
   box(x-r-4,y+Math.floor(r*.72),2*r+8,5,wood);
 }
 g.fillStyle(0x26302d,.35).fillEllipse(w/2,124,w+14,30);
 box(7,23,w-14,100,wood);box(12,27,w-24,89,l>=4?0xffe4af:0xe5ae69);
 for(let i=16;i<w-14;i+=10)box(i,43,2,70,0xcb9058);
 for(let i=8;i<w-8;i+=21)box(i,112,19,9,0x967963);
 box(0,-4,w,51,wood);
 for(let j=0;j<5;j++)for(let i=4;i<w-10;i+=12){
   box(i,j*9,11,8,roof);box(i,j*9,10,2,(i+j)%3?0xef9657:gold);
 }
 box(w-48,-20,18,34,wood);box(w-45,-18,12,28,0xb66947);box(w-51,-24,24,6,wood);
 if(l>=3){box(w/2-57,-37,114,76,wood);box(w/2-52,-33,104,68,0xffdc96);gable(w/2,-78,62);windowAt(w/2,9);}
 for(const x of [34,w-31]){
   if(l>=4){box(x-29,-27,58,137,wood);box(x-25,-25,50,130,0xfde2aa);gable(x,-62,36);windowAt(x,5);}
   windowAt(x,56);
   if(l===5){box(x-2,-94,4,35,wood);box(x+2,-94,25,13,0xcf3747);box(x+2,-94,21,3,gold);}
 }
 if(l>=2)for(const x of [w/2-47,w/2+47]){box(x-5,63,10,56,wood);box(x-3,63,4,54,gold);}
 if(l>=3)for(const x of [87,w-87])windowAt(x,72);
 const mid=w/2;
 box(mid-19,71,38,51,wood);box(mid-14,75,28,44,0xa44e32);box(mid-9,79,18,13,gold);box(mid+7,100,4,4,gold);
 gable(mid,l===1?35:27,l===1?36:55);
 for(let i=0;i<3;i++){box(mid-23-i*4,118+5*i,46+i*8,5,wood);box(mid-23-i*4,118+5*i,46+i*8,3,0xe7a45f);}
}

export function lake(scene:Phaser.Scene){
 const g=scene.add.graphics(),banks=[];
 for(let y=-136;y<=136;y+=4){
   const half=Math.round(182*Math.sqrt(1-(y/140)**2)+13*Math.sin(y/23)),x=1184+Math.round(17*Math.sin(y/38)),cy=592+y;
   banks.push({x:x-half,y:cy,width:half*2,height:4});
   for(const [i,color] of [0x396e46,0x895b39,0xe8bc72,0x79d6bf,0x36a9b5,0x26859e,0x236988].entries()){
     const gap=[0,6,11,17,24,40,82][i];
     if(Math.abs(y)<140-gap&&half>gap)g.fillStyle(color).fillRect(x-half+gap,cy,(half-gap)*2,4);
   }
 }
 for(let i=0;i<85;i++){
   const x=1184+Math.cos(i*3.7)*(i%13)*10,y=592+Math.sin(i*3.7)*(i%13)*7;
   g.fillStyle(0xa0f9ed,.48).fillRect(x,y,6+i%14,2);
   if(i%7===0){g.fillStyle(0x407a4a).fillEllipse(x,y,23,12).fillStyle(0x95c94e).fillEllipse(x,y-3,21,10).fillStyle(0xffb3bd).fillRect(x-4,y-9,9,6).fillStyle(0xffedac).fillRect(x-1,y-10,3,4);}
 }
 for(let i=0;i<24;i++){
   const x=1184+153*Math.cos(i*.42),y=592+119*Math.sin(i*.42);
   g.fillStyle(0x486448).fillEllipse(x,y,20,12).fillStyle(0xafa88a).fillEllipse(x-2,y-3,16,9);
   for(let k=0;k<3;k++)g.fillStyle(0x537634).fillRect(x+k*5,y-18-k*4,3,18+k*4).fillStyle(0x975135).fillRect(x+k*5,y-20-k*4,4,8);
 }
 g.generateTexture('lake',1440,768);g.destroy();scene.add.image(0,0,'lake').setOrigin(0);
 return banks;
}
