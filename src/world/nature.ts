import type Phaser from 'phaser';
import {POND,pondWater} from './pondGeometry';
import {rainAge,raining} from '../simulation/rain';
import {MAP_HEIGHT as H, MAP_WIDTH as W,type Point} from './topDown';

const unit=(x:number)=>Math.max(0,Math.min(1,x));
export function farmNature(scene:Phaser.Scene,trees:Point[]){
  const water=scene.add.graphics().setDepth(1);
  const sky=scene.add.graphics().setDepth(H+205);
  const badge=document.querySelector<HTMLElement>('#rain-bonus')!;
  scene.events.once('shutdown',()=>{badge.hidden=true;});
  const pools=[[930,800],[1410,408],[865,330],[1230,1030],[1770,540],[427,890],[160,310],[1650,925],[2100,896],[730,810]];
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
      water.fillStyle(0x438aab,.45*damp).fillEllipse(x,y,67*damp,17*damp).fillEllipse(x+25,y+4,34*damp,10*damp)
        .fillStyle(0xdfffff,.69*damp).fillRect(x-17,y-3,21*damp,2).fillRect(x+11,y+3,14*damp,2);
    }
    if(wet){
      sky.fillStyle(0x26486e,.19*wet).fillRect(0,0,W,H);
      const wind=100+44*Math.sin(t*.8);
      for(let i=0;i<Math.min(440,view.width*view.height/3800);i++){
        const phase=(t*(.55+i%5*.08)+i*.781)%1;
        const x=view.x+(i*237.19+W-phase*wind)%view.width,y=view.y+phase*view.height;
        sky.lineStyle(1.4,0xd5f6ff,.46*wet).lineBetween(x,y,x+wind*.035,y-16);
        if(i%5===0){
          const q=(t*3+i*.17)%1,sx=view.x+(i*171)%view.width,sy=view.y+(i*97)%view.height;
          sky.lineStyle(1,0xe7ffff,wet*(1-q)).strokeEllipse(sx,sy,q*17,q*6,10)
            .fillStyle(0xe7ffff,wet*(1-q)).fillRect(sx+5*q,sy-5*q,2,2).fillRect(sx-5*q,sy-4*q,2,2);
        }
      }
    }
    if(clear){
      sky.fillStyle(0xffdf84,.095*clear).fillRect(0,0,W,H);
      for(let i=0;i<20;i++){
        const x=i*172+30*Math.sin(i+t*.25);
        sky.fillStyle(0xfff5bd,clear*(i%2?.045:.105)).fillTriangle(x,0,x+110,0,x-620,H);
      }
    }
  };
}
