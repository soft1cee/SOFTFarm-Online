import type Phaser from 'phaser';
import { MAP_HEIGHT, MAP_WIDTH } from './topDown';
import { winterPhase } from './winter';

export const SANTA_HAT='santa-hat';
export const SANTA_HAT_ART='/assets/winter/santa-hat.png';
const SLEIGH='santa-sleigh';

export function preloadHoliday(scene:Phaser.Scene):void {
  scene.load.image(SANTA_HAT,SANTA_HAT_ART);
  scene.load.image(SLEIGH,'/assets/winter/santa-sleigh.png');
}

export function sleighPosition(now:number) {
  const phase=winterPhase(now);
  if(!phase)return null;
  const angle=phase.seconds*Math.PI*2/32;
  return {
    x:MAP_WIDTH/2+Math.cos(angle)*MAP_WIDTH*0.37,
    y:MAP_HEIGHT/2+Math.sin(angle)*MAP_HEIGHT*0.36+Math.sin(angle*5)*9,
    facingLeft:Math.sin(angle)>0,
  };
}

export class HolidayEffects {
  private hats=new Map<string,{hat:Phaser.GameObjects.Image;snow:Phaser.GameObjects.Graphics}>();
  private sleigh?:Phaser.GameObjects.Image;
  private trail?:Phaser.GameObjects.Graphics;

  constructor(private scene:Phaser.Scene){}

  removeHat(id:string):void {
    const entry=this.hats.get(id);
    if(!entry)return;
    entry.hat.destroy();entry.snow.destroy();
    this.hats.delete(id);
  }

  updateHat(id:string,sprite:Phaser.GameObjects.Sprite,visible:boolean,time:number):void {
    if(!visible){this.removeHat(id);return;}
    let entry=this.hats.get(id);
    if(!entry){
      entry={hat:this.scene.add.image(0,0,SANTA_HAT).setOrigin(.5,.86).setScale(1.14),snow:this.scene.add.graphics()};
      this.hats.set(id,entry);
    }
    const x=sprite.x+3,y=sprite.y-sprite.displayHeight*.80;
    entry.hat.setPosition(x,y).setDepth(sprite.depth+.14);
    entry.snow.clear().setPosition(x,y-8).setDepth(sprite.depth+.12);
    const pulse=.12+Math.sin(time/290)*.035;
    entry.snow.fillStyle(0xe9f8ff,pulse).fillEllipse(0,-2,40,28);
    entry.snow.fillStyle(0xf4faff,pulse).fillEllipse(0,-2,29,20);
    for(let i=0;i<6;i++){
      const p=((time+i*181)%1100)/1100;
      const dx=(i%2?1:-1)*(12+i%3*5+p*6),dy=-17+i*3+p*14;
      const alpha=Math.sin(Math.PI*p)*.88;
      entry.snow.fillStyle(0xffffff,alpha).fillRect(dx,dy,1,3);
      entry.snow.fillRect(dx-1,dy+1,3,1);
    }
  }

  updateSleigh(now:number):void {
    const position=sleighPosition(now);
    if(!position){
      this.sleigh?.setVisible(false);this.trail?.setVisible(false);
      return;
    }
    this.sleigh??=this.scene.add.image(0,0,SLEIGH).setDepth(MAP_HEIGHT+208);
    this.trail??=this.scene.add.graphics().setDepth(MAP_HEIGHT+207);
    const {x,y,facingLeft}=position;
    this.sleigh.setVisible(true).setPosition(x,y).setFlipX(facingLeft);
    this.trail.clear().setVisible(true);
    for(let i=0;i<10;i++){
      const p=((now+i*111)%1100)/1100;
      const dx=(facingLeft?1:-1)*(57+p*105);
      const dy=Math.sin(i*2.7+p*4)*12+p*20;
      this.trail.fillStyle(0xeaf7ff,Math.sin(Math.PI*p)*.68)
        .fillRect(x+dx,y+dy,2,2);
    }
  }
}
