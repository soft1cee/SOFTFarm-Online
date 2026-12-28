import type Phaser from 'phaser';
import {POND,pondWater} from './pondGeometry';
import {rainAge,raining} from '../simulation/rain';
import {MAP_HEIGHT as H, MAP_WIDTH as W,MAP_VISUAL_TOP,MAP_VISUAL_HEIGHT,type Point} from './topDown';

const unit=(x:number)=>Math.max(0,Math.min(1,x));
export function farmNature(scene:Phaser.Scene,trees:Point[]){
  const water=scene.add.graphics().setDepth(1);
  const sky=scene.add.graphics().setDepth(H+205);
  const badge=document.querySelector<HTMLElement>('#rain-bonus')!;
  scene.events.once('shutdown',()=>{badge.hidden=true;});
  const pools=[[930,800],[1410,408],[865,330],[1230,1030],[1770,540],[427,890],[160,310],[1650,925],[2100,896],[730,810]];
  // Reuse independent, deterministic screen-space drops; uneven lengths,
  // speeds and strengths break the old synchronized diagonal rain grid.
  let rainSeed=0x5eab2a;
  const random=()=>((rainSeed=Math.imul(rainSeed,1664525)+1013904223>>>0)/4294967296);
  const drops=Array.from({length:320},()=>({
    x:random(),y:random(),speed:.34+random()*.82,length:8+random()*15,
    alpha:.12+random()*.17,drift:.035+random()*.05
  }));
  const wrap=(n:number)=>n-Math.floor(n);
  let last=-Infinity,flight=Date.now()+2500,altitude=0,dir=1,count=3;
  return (now:number)=>{
    if(Math.abs(now-last)<50)return;
    last=now;
    const t=now/1000,age=rainAge(now)/1000;
    const wet=unit(age/6)*unit((600-age)/6);
    const clear=unit((age-600)/6)*unit((685-age)/65);
    badge.hidden=!raining(now);
    const view=scene.cameras.main.worldView;
    sky.clear();water.clear();
    if(view.right>980&&view.left<1390&&view.bottom>350&&view.top<1240){
      for(let i=0;i<48;i++){
        const x=POND.x+Math.cos(i*5)*((i*29)%133)+6*Math.sin(t+i);
        const y=POND.y+Math.sin(i*5)*((i*29)%385);
        if(!pondWater(x,y)||!pondWater(x+18,y+8)||Math.abs(y-832)<46)continue;
        const pulse=(1+Math.sin(t*2+i*13))/2;
        water.fillStyle(0xbafffa,pulse*.77).fillRect(x,y,3+14*pulse,2).fillRect(x-4,y+4,5,1);
        if(i%7===0){
          const p=(t*.44+i*.31)%1;
          water.lineStyle(1,0xd0ffff,.72*(1-p)).strokeEllipse(x,y,p*42,p*16,18);
        }
      }
      for(let i=0;i<3;i++){
        const a=t*.38+i*2.1,x=POND.x+90*Math.sin(a),y=POND.y+320*Math.cos(a*2+i);
        if(!pondWater(x,y)||Math.abs(y-832)<46)continue;
        const tail=x-(Math.cos(a)>0?9:-9);
        water.fillStyle(0x103e5e,.53).fillEllipse(x,y,15,6).fillTriangle(x,y,tail,y-4+Math.sin(t*9),tail,y+4);
      }
    }
    for(let i=0;i<trees.length;i++){
      const tree=trees[i],p=(t/(5+i%4)+i*.618)%1;
      const x=tree.x+55*p+13*Math.sin(10*p+i),y=tree.y-68+90*p;
      if(!view.contains(x,y))continue;
      sky.fillStyle([0xf3cb50,0xadd643,0xe98d39][i%3],Math.sin(p*Math.PI))
        .fillRect(x,y,3+3*Math.cos(p*16)**2,3).fillRect(x+2,y-2,3,2);
    }
    if(now>=flight){
      if(!altitude){altitude=view.y+view.height*(.2+.53*Math.random());dir=Math.random()<.5?1:-1;count=2+Math.floor(Math.random()*4);}
      const u=(now-flight)/11000;
      for(let i=0;i<count;i++){
        const x=(dir>0?u:1-u)*(W+400)-200-dir*i*28;
        const y=altitude+Math.sin(u*6+i*.2)*45+(i%2?1:-1)*i*12;
        const lift=Math.sin(t*10+i)*6;
        sky.lineStyle(3,0x253945,.9).lineBetween(x-10,y-lift,x,y).lineBetween(x,y,x+10,y-lift)
          .fillStyle(0xfff4cd).fillRect(x-2,y,5,2);
      }
      if(u>1){flight=now+8000+Math.random()*26000;altitude=0;}
    }
    if(age<0||age>685)return;
    const damp=unit(age/70)*unit((680-age)/80);
    for(const [x,y] of pools){
      if(pondWater(x,y))continue;
      water.fillStyle(0x527f85,.30*damp).fillEllipse(x,y,67*damp,17*damp).fillEllipse(x+25,y+4,34*damp,10*damp)
        .fillStyle(0xc8dfdf,.30*damp).fillRect(x-17,y-3,21*damp,2).fillRect(x+11,y+3,14*damp,2);
    }
    if(wet){
      sky.fillStyle(0x294a63,.12*wet).fillRect(0,MAP_VISUAL_TOP,W,MAP_VISUAL_HEIGHT);
      const wind=.78+.24*Math.sin(t*.8);
      const count=Math.min(drops.length,Math.ceil(view.width*view.height/5400));
      for(let i=0;i<count;i++){
        const d=drops[i]!,phase=wrap(t*d.speed+d.y);
        const x=view.x+wrap(d.x-phase*d.drift*wind)*view.width,y=view.y+phase*view.height;
        const dx=d.length*.22*wind,dy=-d.length;
        // Soft translucent halo and a faint tapered-looking core simulate
        // the short motion-blur trail without a separate texture or emitter.
        sky.lineStyle(2.8,0xb9d9e2,d.alpha*.27*wet).lineBetween(x,y,x+dx,y+dy)
          .lineStyle(.8,0xe2f5f3,d.alpha*.73*wet).lineBetween(x,y,x+dx*.86,y+dy*.86);
        if(i%13===0){
          const q=wrap(t*1.9+d.y),sx=view.x+d.x*view.width,sy=view.y+wrap(d.y+.37)*view.height;
          sky.lineStyle(.8,0xddeeea,.19*wet*(1-q)).strokeEllipse(sx,sy,q*12,q*4,10);
        }
      }
    }
    if(clear){
      sky.fillStyle(0xffdf84,.095*clear).fillRect(0,MAP_VISUAL_TOP,W,MAP_VISUAL_HEIGHT);
      for(let i=0;i<20;i++){
        const x=i*172+30*Math.sin(i+t*.25);
        sky.fillStyle(0xfff5bd,clear*(i%2?.045:.105)).fillTriangle(x,MAP_VISUAL_TOP,x+110,MAP_VISUAL_TOP,x-620,H);
      }
    }
  };
}
