import {pens} from './valley';
import Phaser from 'phaser';
import { MAP_HEIGHT as H, MAP_WIDTH as W, MAP_VISUAL_TOP, MAP_VISUAL_HEIGHT } from './topDown';

import {paintTerrain,treeArt} from './meadowArt';

export function landscape(scene:Phaser.Scene,road:(x:number,y:number)=>boolean,bed:(x:number,y:number)=>boolean){
  return paintTerrain(scene,road,bed,Object.values(pens));
}
export const oak=treeArt;

export function daylight(scene:Phaser.Scene,house:()=>Phaser.GameObjects.Container|undefined){
  const clock=document.querySelector<HTMLElement>('#farm-time')!;
  const veil=scene.add.rectangle(0,MAP_VISUAL_TOP,W,MAP_VISUAL_HEIGHT,0x142449).setOrigin(0).setDepth(H+200);
  if(!scene.textures.exists('warm-light')){
    const t=scene.textures.createCanvas('warm-light',128,128)!,c=t.getContext();
    const glow=c.createRadialGradient(64,64,0,64,64,64);
    glow.addColorStop(0,'#fff4aa');glow.addColorStop(.23,'#ffae4866');glow.addColorStop(1,'#ff8a2200');
    c.fillStyle=glow;c.fillRect(0,0,128,128);t.refresh();
  }
  // Soft wash across the single garden enclosure at night. Broad low-opacity
  // fill from the perimeter lighting, not an isolated visible light source.
  if(!scene.textures.exists('garden-ambient-v1')){
    const t=scene.textures.createCanvas('garden-ambient-v1',128,128)!,c=t.getContext();
    const diffuse=c.createRadialGradient(64,64,0,64,64,64);
    diffuse.addColorStop(0,'rgba(255,214,150,.28)');
    diffuse.addColorStop(.55,'rgba(255,214,150,.22)');
    diffuse.addColorStop(.88,'rgba(255,214,150,.07)');
    diffuse.addColorStop(1,'rgba(255,214,150,0)');
    c.fillStyle=diffuse;c.fillRect(0,0,128,128);t.refresh();
  }
  const gardenAmbient=scene.add.image(560,784,'garden-ambient-v1').setScale(6.2,6.2).setDepth(H+201).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  const glow=(x:number,y:number)=>scene.add.image(x,y,'warm-light').setDepth(H+201).setBlendMode(Phaser.BlendModes.ADD);
  const windows=[glow(0,0),glow(0,0)];
  const lamps=[[389,280],[693,280],[947,280],[1378,280],[948,539],[948,770],[1450,449],[1788,785],[1430,1180],[984,800],[468,376],[812,376],[468,1290],[812,1290],[195,585],[195,989],[896,1155],[1510,302],[1988,429],[1834,717],[2300,846],[1480,1126],[1969,1250],[195,760],[896,760]].map(([x,y])=>{
    const g=scene.add.graphics().setDepth(y);
    // Oak and aged brass lantern, with its own grounded stone footing.
    g.fillStyle(0x294e37,.4).fillEllipse(x+3,y+5,24,8);
    g.fillStyle(0x675746).fillRect(x-8,y-4,16,8).fillStyle(0xc5ae86).fillRect(x-7,y-5,14,3);
    g.fillStyle(0x49362d).fillRect(x-4,y-38,8,38).fillStyle(0x8d6949).fillRect(x-2,y-33,3,30);
    g.fillStyle(0x4c3930).fillRect(x-11,y-50,22,20).fillRect(x-13,y-52,26,4).fillRect(x-8,y-56,16,5).fillRect(x-4,y-59,8,3);
    g.fillStyle(0xb78c57).fillRect(x-10,y-50,20,2).fillRect(x-8,y-33,16,2);
    g.fillStyle(0xffd895).fillRect(x-6,y-47,12,13).fillStyle(0xffedbc).fillRect(x-5,y-46,5,10);
    g.fillStyle(0x8a6a49).fillRect(x-1,y-47,2,13).fillRect(x-6,y-41,12,1);
    g.fillStyle(0xd6a86b).fillRect(x-6,y-54,12,1).fillRect(x-2,y-58,4,1);
    return [glow(x,y-39),glow(x,y).setScale(1.65,.7)];
  });
  const rays=scene.add.graphics().setDepth(H+202).setBlendMode(Phaser.BlendModes.ADD);
  for(let x=-900;x<W;x+=410)for(const w of [22,96,180]){
    rays.fillStyle(0xffdf88,.035).fillPoints([{x,y:MAP_VISUAL_TOP},{x:x+w,y:MAP_VISUAL_TOP},{x:x+w+850,y:H},{x:x+850,y:H}],true);
  }
  let last=-1,lastHouseX=-1;
  return (now:number)=>{
    const minute=Math.floor(now/1000)%1440;
    const home=house();
    if(last===minute&&lastHouseX===home?.x)return;
    lastHouseX=home?.x??-1;
    last=minute;
    const sun=Math.cos((minute-720)*Math.PI/720),night=Phaser.Math.Clamp(.5-sun*1.55,0,1);
    const amber=Math.max(0,1-Math.abs(sun)*2.8);
    veil.setFillStyle(Phaser.Display.Color.GetColor(20+205*amber,33+63*amber,80-36*amber)).setAlpha(.62*night+.08*amber);
    rays.setAlpha(Math.max(0,sun)*.6+amber*.8);
    gardenAmbient.setAlpha(night*.24);
    if(home)windows.forEach((light,i)=>light.setPosition(home.x+(i?2*(25.5*32-home.x)-31:34),home.y+56).setAlpha(night*.85));
    for(const [lamp,pool] of lamps){lamp.setAlpha(night);pool.setAlpha(night*.53);}
    clock.textContent=(night>.65?'🌙 ':amber>.25?'🌅 ':'☀️ ')+[Math.floor(minute/60),minute%60].map(v=>String(v).padStart(2,'0')).join(':');
  };
}
