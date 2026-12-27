import Phaser from 'phaser';
import type { NewFashionEffectId } from '../simulation/fashionEffects';

export type FashionLayers=[Phaser.GameObjects.Graphics,Phaser.GameObjects.Graphics,Phaser.GameObjects.Graphics?];
const diamond=(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,c:number,a=1)=>{
  g.fillStyle(c,a).fillPoints([{x,y:y-r},{x:x+r,y},{x,y:y+r},{x:x-r,y}],true);
};
const pixelStar=(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,color:number,alpha=1)=>{
  g.fillStyle(color,alpha).fillRect(x-1,y-r,2,r*2+1).fillRect(x-r,y-1,r*2+1,2);
};
function drawPetalWing(g:Phaser.GameObjects.Graphics):void{
  // Layered petal silhouettes, dark plum edge, coral-pink and cream shading.
  const petal=(x:number,y:number,w:number,h:number,rot:number)=>{
    const shape=(points:number[][],color:number,alpha=1)=>{
      const cos=Math.cos(rot),sin=Math.sin(rot);
      g.fillStyle(color,alpha).fillPoints(points.map(([px,py])=>({x:x+px*cos-py*sin,y:y+px*sin+py*cos})),true);
    };
    shape([[0,0],[w*.20,-h*.65],[w*.63,-h],[w*.93,-h*.76],[w,-h*.28],[w*.78,h*.36],[w*.35,h*.56]],0x69334d);
    shape([[2,0],[w*.24,-h*.54],[w*.63,-h+2],[w*.86,-h*.64],[w-2,-h*.24],[w*.72,h*.30],[w*.34,h*.40]],0xf48cae);
    shape([[4,-1],[w*.31,-h*.54],[w*.64,-h+3],[w*.87,-h*.43],[w*.60,-h*.26],[w*.32,h*.14]],0xffc4ce);
    shape([[w*.34,-h*.44],[w*.61,-h*.74],[w*.70,-h*.66],[w*.51,-h*.35]],0xffebdc);
  };
  // broad butterfly-like fan rather than another straight feather wing
  petal(0,1,39,12,-.65);petal(1,3,38,12,-.22);
  petal(1,5,31,13,.20);petal(0,7,23,11,.55);
  g.fillStyle(0xffd892).fillRect(2,-2,3,3).fillRect(6,2,2,2);
}
function drawHalo(g:Phaser.GameObjects.Graphics):void{
  // Faceted floating diadem; leave the character's face visible.
  g.fillStyle(0x6e432e).fillPoints([{x:-18,y:2},{x:-15,y:-8},{x:-8,y:-2},{x:0,y:-15},{x:8,y:-2},{x:15,y:-8},{x:18,y:2},{x:12,y:7},{x:-12,y:7}],true);
  g.fillStyle(0xd58b35).fillPoints([{x:-16,y:1},{x:-14,y:-6},{x:-7,y:0},{x:0,y:-12},{x:7,y:0},{x:14,y:-6},{x:16,y:1},{x:11,y:5},{x:-11,y:5}],true);
  g.fillStyle(0xffd675).fillRect(-12,1,24,3).fillRect(-4,-6,8,5).fillRect(-1,-10,2,4);
  diamond(g,0,-3,4,0xfff0b0);diamond(g,-10,0,2,0xffe0a0);diamond(g,10,0,2,0xffe0a0);
  g.fillStyle(0xfff4ca).fillRect(-10,1,20,1);
}
export function animateFashion(time:number,sprite:Phaser.GameObjects.Sprite,id:NewFashionEffectId,create:()=>Phaser.GameObjects.Graphics,layers?:FashionLayers):FashionLayers{
  if(!layers){
    layers=[create(),create(),create()];
    if(id==='sakura-wings'){drawPetalWing(layers[0]);drawPetalWing(layers[1]);}
    if(id==='star-halo')drawHalo(layers[0]);
  }
  const [first,second,sparks]=layers;
  const backY=sprite.y-sprite.displayHeight*.5-3,headY=sprite.y-sprite.displayHeight;
  const beat=Math.sin(time/230);
  if(id==='sakura-wings'){
    for(const [index,wing] of [first,second].entries()){
      const side=index===0?-1:1;
      wing.setVisible(true).setPosition(sprite.x+side*sprite.displayWidth*.21,backY)
        .setDepth(sprite.depth-.1).setScale(side*(.88+.10*beat),.92)
        .setRotation(side*(.06+.12*beat)).setAlpha(.98);
    }
    sparks!.clear().setVisible(true).setPosition(sprite.x,backY).setDepth(sprite.depth-.04);
    for(let i=0;i<6;i++){
      const phase=((time+i*313)%1700)/1700,side=i%2?-1:1;
      const x=Math.round(side*(16+phase*34)+Math.sin(phase*Math.PI*2+i)*4);
      const y=Math.round(-17+phase*41),alpha=Math.sin(Math.PI*phase)*.84;
      diamond(sparks!,x,y,3,0xf48cae,alpha*.32);
      sparks!.fillStyle(0xffbfd2,alpha).fillRect(x-1,y,3,2).fillRect(x,y-1,2,3);
    }
  }else if(id==='firefly-aura'){
    first.clear().setVisible(true).setPosition(sprite.x,backY).setDepth(sprite.depth-.12);
    second.clear().setVisible(true).setPosition(sprite.x,backY).setDepth(sprite.depth+.08);
    sparks!.clear().setVisible(false);
    for(let i=0;i<10;i++){
      const angle=time/970+i*Math.PI*2/10,depth=Math.sin(angle);
      const x=Math.round(Math.cos(angle)*33),y=Math.round(depth*16+Math.sin(time/420+i)*6);
      const pulse=.58+.40*(.5+.5*Math.sin(time/280+i*1.7)),g=depth<0?first:second;
      diamond(g,x,y,8,0xf2a72a,.28*pulse);
      diamond(g,x,y,5,0xffc23c,.62*pulse);
      pixelStar(g,x,y,i%3===0?4:3,0xffe27a,pulse);
      g.fillStyle(0xffffe8,pulse).fillRect(x,y,1,1);
    }
  }else{
    const y=headY-7+Math.sin(time/300)*3;
    first.setVisible(true).setPosition(sprite.x,y).setDepth(sprite.depth+.2).setScale(.92);
    second.clear().setVisible(true).setPosition(sprite.x,y).setDepth(sprite.depth+.15);
    // Orbiting star glints, no particle objects or timers.
    for(let i=0;i<5;i++){
      const a=time/1100+i*Math.PI*2/5,x=Math.round(Math.cos(a)*25),py=Math.round(Math.sin(a)*8);
      const alpha=.45+.45*(.5+.5*Math.sin(time/230+i));
      diamond(second,x,py,5,0xffd75f,alpha*.20);pixelStar(second,x,py,3,0xfff7cf,alpha);
    }
    sparks!.clear().setVisible(false);
  }
  return layers;
}
