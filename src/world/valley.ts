import type Phaser from 'phaser';
import {tileToWorld,worldToTile} from './topDown';
import {cottageArtwork} from './houseArt';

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
export function cottage(g:G,w:number,l:number,offsetX=0,offsetY=0){
  for(const mark of cottageArtwork(w,l)){
    g.fillStyle(mark.color,mark.alpha);
    if(mark.kind==='rect')g.fillRect(mark.x+offsetX,mark.y+offsetY,mark.w,mark.h);
    else g.fillEllipse(mark.x+offsetX,mark.y+offsetY,mark.w,mark.h);
  }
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
