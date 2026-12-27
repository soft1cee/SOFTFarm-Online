import type Phaser from 'phaser';
import {tileToWorld,worldToTile} from './topDown';
import {cottageArtwork} from './houseArt';
import {pondArt} from './meadowArt';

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

export const lake=pondArt;
