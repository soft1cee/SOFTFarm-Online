import Phaser from 'phaser';
import type { Rect, Position } from '../simulation/movement';
import { KittenMotion,type KittenFocus } from '../simulation/kittenMotion';

const CAT_KEY='thangthang-v1';
const OWNER_NAME='soft1cee';
// Match the existing authenticated profile without storing its raw account ID
// in the public game bundle. No new query, broadcast, subscription or save.
const OWNER_FINGERPRINT='340bc5ac59c9005c2e65d4bc93f8b3ac5954e39de6c875937653246515c5fa3a';
export function isKittenOwnerName(name:string):boolean{return name.trim().toLowerCase()===OWNER_NAME;}
export async function kittenIdentityMatches(id:string,expected=OWNER_FINGERPRINT):Promise<boolean>{
  if(!id||!globalThis.crypto?.subtle)return false;
  try{
    const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(id.toLowerCase()));
    return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')===expected;
  }catch{return false;}
}
export class KittenIdentity{
  private matches=new Map<string,boolean|null>();
  verified(id:string|undefined,name:string):boolean{
    if(!id||!isKittenOwnerName(name))return false;
    const known=this.matches.get(id);
    if(known!==undefined)return known===true;
    if(this.matches.size>=64)this.matches.delete(this.matches.keys().next().value!);
    this.matches.set(id,null);
    void kittenIdentityMatches(id).then(ok=>this.matches.set(id,ok));
    return false;
  }
}
export function preloadThangThang(scene:Phaser.Scene):void{
  scene.load.spritesheet(CAT_KEY,'/assets/characters/thangthang.png?v=1.1.3',{frameWidth:64,frameHeight:64});
}
/** Purely local visual companion. Everyone has one near their cottage;
 * existing co-op player positions let it recognize the verified owner on visits. */
export class ThangThangNpc{
  readonly identity=new KittenIdentity();
  private readonly motion=new KittenMotion();
  private sprite:Phaser.GameObjects.Sprite;
  private shadow:Phaser.GameObjects.Ellipse;
  private label:Phaser.GameObjects.Text;
  private shown=false;
  private room='';
  constructor(private readonly scene:Phaser.Scene){
    this.shadow=scene.add.ellipse(0,0,24,7,0x23372a,.27).setVisible(false);
    this.sprite=scene.add.sprite(0,0,CAT_KEY,0).setOrigin(.5,56/64).setScale(.88).setVisible(false).setName('ถังถัง');
    this.label=scene.add.text(0,0,'ถังถัง',{fontFamily:'Tahoma, Arial, sans-serif',fontSize:'13px',fontStyle:'bold',color:'#fff4db',backgroundColor:'#493428',padding:{x:6,y:3},align:'center'}).setOrigin(.5,1).setDepth(100000).setResolution(2).setVisible(false);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{this.sprite.destroy();this.shadow.destroy();this.label.destroy();});
  }
  update(now:number,delta:number,blockers:Rect[],focus:KittenFocus|null,room:string,visible:boolean,hoverEnabled:boolean):void{
    if(!visible){this.shown=false;this.sprite.setVisible(false);this.shadow.setVisible(false);this.label.setVisible(false);return;}
    if(!this.shown||room!==this.room){this.motion.reset(now,blockers,focus);this.room=room;this.shown=true;}
    const v=this.motion.step(now,delta,blockers,focus),x=Math.round(v.x),y=Math.round(v.y);
    this.shadow.setPosition(x,y-1).setDepth(y-.5).setScale(1-v.lift*.022,1-v.lift*.03).setVisible(true);
    this.sprite.setPosition(x,y-v.lift).setDepth(y+.25).setFrame(v.frame).setFlipX(v.flip).setVisible(true);
    const pointer=this.scene.input.activePointer;
    const camera=this.scene.cameras.main;
    const p=camera.getWorldPoint(pointer.x,pointer.y);
    const short=v.pose==='sleep'||(v.pose==='lie'&&v.frame>29);
    const hovered=hoverEnabled&&!pointer.wasTouch&&pointer.x>=0&&pointer.y>=0&&pointer.x<camera.width&&pointer.y<camera.height&&
      Math.abs(p.x-x)<23&&p.y>=y-v.lift-(short?26:41)&&p.y<=y+4;
    this.label.setVisible(hovered).setPosition(x,y-v.lift-(short?25:43));
  }
}
