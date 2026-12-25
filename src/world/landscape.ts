import {pens} from './valley';
import Phaser from 'phaser';
import { MAP_HEIGHT as H, MAP_WIDTH as W } from './topDown';

function randomStream(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

// Static details are painted once, including the meandering paths to the pens.
export function landscape(scene:Phaser.Scene,road:(x:number,y:number)=>boolean,bed:(x:number,y:number)=>boolean){
  const texture=scene.textures.get('farm-ground') as Phaser.Textures.CanvasTexture;
  const ctx=texture.getContext(),rand=randomStream(49);
  const rect=(x:number,y:number,w:number,h:number,color:string)=>{
    ctx.fillStyle=color;ctx.fillRect(Math.floor(x),Math.floor(y),w,h);
  };
  const zones=Object.values(pens);
  for(let y=0;y<H;y+=4)for(let x=0;x<W;x+=4){
    const col=x>>5,row=y>>5;
    if(bed(col,row))continue;
    const wave=Math.sin(x/64+y/85)+Math.sin(y/41-x/105)+Math.sin(x/123-y/33);
    if(road(col,row)){
      rect(x,y,4,4,rand()<.09?'#eabb73':'#deb06a');
      const u=(x+(y%24<12?8:0))%20,v=y%12;
      if(u<16&&Math.sin((x-u)*17+(y-v)*.7)>.08){
        rect(x,y,4,4,v===8?'#c89456':'#eac080');
        if(v===0)rect(x,y,4,2,'#f5d396');
      }
      continue;
    }
    const pen=zones.find(p=>col>=p.left&&col<p.left+16&&row>=p.top&&row<=p.bottom);
    const shade=wave+rand()*.8;
    const base=pen?(row<=14?'#96bf5a':row<=27?'#abbd56':'#77b663'):
      shade< -1.5?'#539749':shade<-.45?'#69ab49':shade<1?'#80bb4e':shade<2?'#90c34e':'#a1ca57';
    rect(x,y,4,4,base);
    if(rand()<.085){
      rect(x,y,4,2,'#396f4055');rect(x,y-2,2,3,'#c5e86899');
      if(rand()<.34)rect(x+4,y-4,2,5,'#538c38');
    }
    if(!pen&&shade<-.7&&rand()<.09){
      rect(x,y-4,2,6,'#39733b');
      rect(x-2,y-6,6,4,['#ffe187','#fff4ce','#ff9072','#dcb2ff'][Math.floor(rand()*4)]);
      rect(x,y-6,2,2,'#fffacd');
    }
    if(x<64||x>=W-64||y<64||y>=H-64)rect(x,y,4,4,'#103d39aa');
  }
  // Sunflower drifts, in clusters with open walking space.
  for(const [cx,cy] of [[345,339],[287,869],[1050,380],[1250,370],[1070,900],[371,916],[184,1160],[2180,415],[2290,1050],[1290,1220]]){
    for(let i=0;i<38;i++){
      const x=cx+(rand()+rand()-1)*88,y=cy+(rand()+rand()-1)*48;
      rect(x-5,y,13,3,'#37693866');rect(x,y-12,3,13,'#407d37');
      rect(x-4,y-7,6,3,'#599334');rect(x+2,y-5,6,3,'#a9d945');
      rect(x-4,y-15,11,6,'#e89528');rect(x-2,y-17,7,10,'#ffcf36');
      rect(x,y-14,4,4,'#85452a');rect(x-3,y-16,4,2,'#fff59b');
    }
  }
  texture.refresh();
}

export function oak(scene:Phaser.Scene,x:number,y:number,fruit:boolean){
  const variant=Math.abs(x*7+y*13)%7,key='oak-'+variant+'-'+fruit;
  if(!scene.textures.exists(key)){
    const t=scene.textures.createCanvas(key,64,72)!,c=t.getContext(),rand=randomStream(variant+120);
    const palette=variant%2?['#173f38','#215944','#318044','#65a942','#9cce52','#d3eb76']:['#193f37','#23613e','#438539','#82ad35','#bbd64e','#ffed89'];
    c.fillStyle='#163c3570';c.beginPath();c.ellipse(36,62,26,7,0,0,7);c.fill();
    for(const [left,width,color] of [[27,10,'#4a3027'],[29,6,'#905334'],[29,2,'#cf8443']] as const){
      c.fillStyle=color;c.fillRect(left,34,width,30);
    }
    for(const [a,b,r] of [[32,36,19],[18,37,15],[46,35,15],[18,25,13],[44,21,14],[30,17,16],[32,31,12]]){
      for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
        const d=Math.hypot(i,j)/r;
        if(d>1+rand()*.09)continue;
        const light=2.9-d*1.6-(i+j)/r*1.4+rand()*1.5;
        c.fillStyle=palette[Math.min(5,Math.max(0,Math.floor(light)))];c.fillRect(a+i,b+j,1,1);
      }
      if(fruit){c.fillStyle='#9d3230';c.fillRect(a,b+5,5,5);c.fillStyle='#fe6241';c.fillRect(a,b+5,4,4);c.fillStyle='#ffde86';c.fillRect(a,b+5,2,1);}
    }
    t.refresh();
  }
  scene.add.image(x,y+18,key).setOrigin(.5,64/72).setScale(1.6+variant*.09).setDepth(y+18);
}

export function daylight(scene:Phaser.Scene,house:()=>Phaser.GameObjects.Container|undefined){
  const clock=document.querySelector<HTMLElement>('#farm-time')!;
  const veil=scene.add.rectangle(0,0,W,H,0x142449).setOrigin(0).setDepth(H+200);
  if(!scene.textures.exists('warm-light')){
    const t=scene.textures.createCanvas('warm-light',128,128)!,c=t.getContext();
    const glow=c.createRadialGradient(64,64,0,64,64,64);
    glow.addColorStop(0,'#fff4aa');glow.addColorStop(.23,'#ffae4866');glow.addColorStop(1,'#ff8a2200');
    c.fillStyle=glow;c.fillRect(0,0,128,128);t.refresh();
  }
  const glow=(x:number,y:number)=>scene.add.image(x,y,'warm-light').setDepth(H+201).setBlendMode(Phaser.BlendModes.ADD);
  const windows=[glow(0,0),glow(0,0)];
  const lamps=[[389,280],[693,280],[947,280],[1378,280],[900,539],[898,770],[1450,449],[1788,785],[1430,1180],[1070,765],[424,435],[854,445],[428,734],[852,735],[1510,302],[1988,429],[1834,717],[2300,846],[1480,1126],[1969,1250],[53,410],[53,766],[174,572],[298,573]].map(([x,y])=>{
    const g=scene.add.graphics().setDepth(y);
    g.fillStyle(0x452f2b).fillRect(x-4,y-38,8,39).fillRect(x-9,y-48,18,18).fillRect(x-12,y-50,24,4);
    g.fillStyle(0xbd7841).fillRect(x-2,y-30,3,28).fillRect(x-6,y-55,12,5);
    g.fillStyle(0xffdb89).fillRect(x-5,y-45,10,12);
    return [glow(x,y-39),glow(x,y).setScale(1.65,.7)];
  });
  const rays=scene.add.graphics().setDepth(H+202).setBlendMode(Phaser.BlendModes.ADD);
  for(let x=-900;x<W;x+=410)for(const w of [22,96,180]){
    rays.fillStyle(0xffdf88,.035).fillPoints([{x,y:0},{x:x+w,y:0},{x:x+w+850,y:H},{x:x+850,y:H}],true);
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
    if(home)windows.forEach((light,i)=>light.setPosition(home.x+(i?2*(25.5*32-home.x)-31:34),home.y+56).setAlpha(night*.85));
    for(const [lamp,pool] of lamps){lamp.setAlpha(night);pool.setAlpha(night*.53);}
    clock.textContent=(night>.65?'🌙 ':amber>.25?'🌅 ':'☀️ ')+[Math.floor(minute/60),minute%60].map(v=>String(v).padStart(2,'0')).join(':');
  };
}
