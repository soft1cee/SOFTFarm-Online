type Rect={left:number;top:number;width:number;height:number;right:number;bottom:number};
export type TutorialPlotGuide=(tool:'hoe'|'seed'|'water'|'harvest')=>Rect|null;
const tools=['hoe','seed','water','harvest'] as const;
const viewport=()=>({w:document.documentElement.clientWidth,h:document.documentElement.clientHeight});
const visible=(el:Element|null):el is HTMLElement=>el instanceof HTMLElement&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
const pick=(selector:string)=>[...document.querySelectorAll(selector)].find(visible)??null;
const overlaps=(a:Rect,b:Rect)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
const bounds=(left:number,top:number,width:number,height:number):Rect=>({left,top,width,height,right:left+width,bottom:top+height});
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(n,Math.max(min,max)));

export function createTutorialGuide(card:HTMLElement,getState:()=>{step:number;active:boolean},plotGuide?:TutorialPlotGuide){
  const panel=document.querySelector<HTMLElement>('#shop-panel')!;
  const content=document.querySelector<HTMLElement>('#shop-content')!;
  const arrow=document.createElement('div');arrow.id='tutorial-guide-arrow';arrow.setAttribute('aria-hidden','true');arrow.hidden=true;
  const ring=document.createElement('div');ring.id='tutorial-guide-ring';ring.setAttribute('aria-hidden','true');ring.hidden=true;
  document.body.append(arrow,ring);
  let selectedStep=-1,priorStep=-1,highlight:HTMLElement|null=null,frame=0,timer:number|undefined;
  const setHighlight=(el:HTMLElement|null)=>{if(highlight===el)return;highlight?.classList.remove('tutorial-guide-highlight');highlight=el;highlight?.classList.add('tutorial-guide-highlight');};
  const detach=()=>{panel.classList.remove('tutorial-in-panel');if(card.parentElement!==document.body)document.body.append(card);card.classList.remove('tutorial-panel-card');};
  const stop=()=>{setHighlight(null);arrow.hidden=ring.hidden=true;};
  const sync=()=>{
    frame=0;const {active,step}=getState();
    if(step!==priorStep){priorStep=step;selectedStep=-1;}
    if(!active||!document.body.classList.contains('game-ready')||!document.querySelector<HTMLElement>('#account-modal')?.hidden||document.body.classList.contains('staff-visiting')){
      detach();stop();return;
    }
    let target:HTMLElement|null=null,plot:Rect|null=null,kind='';
    const inPanel=!panel.hidden;
    if(inPanel){
      if(card.parentElement!==panel)panel.insertBefore(card,content);
      card.classList.add('tutorial-panel-card');panel.classList.add('tutorial-in-panel');
      card.style.removeProperty('left');card.style.removeProperty('top');arrow.hidden=ring.hidden=true;
      const mode=panel.dataset.mode;
      if(step===4&&mode==='market'){
        target=pick('#market-sell-quantity')?pick('#shop-content .market-quantity button[type=submit]'):pick('#shop-content [data-sell-product]:not(:disabled)');
        kind=target?.matches('[type=submit]')?'sell-confirm':'sell-product';
      }else if(step===5&&mode==='shop'){
        target=pick('#shop-buy-quantity')?pick('#shop-content .market-quantity button[type=submit]'):pick('#shop-content [data-buy-seed]:not(:disabled)');
        if(!target)target=pick('#shop-content [data-shop-tab=seeds]');
        kind=target?.matches('[type=submit]')?'buy-confirm':target?.matches('[data-buy-seed]')?'buy-seed':'seed-category';
      }else if(step===6&&mode==='inventory'){
        target=[...content.querySelectorAll<HTMLElement>('.inventory-card')].find(el=>visible(el)&&el.textContent?.includes('จำนวนใช้คงเหลือ'))??null;
        kind='hoe-durability';
      }else if(step===6&&mode==='shop'){
        target=pick('#shop-content [data-buy-hoe]')??pick('#shop-content [data-shop-tab=tools]');
        kind='replace-hoe';
      }else if(step<6){target=pick('#shop-close');kind='close-menu';}
      setHighlight(target);card.dataset.target=kind;
      return;
    }
    detach();
    if(step<4){
      const tool=tools[step]!;
      target=pick('#farm-hud [data-tool='+tool+']');kind=tool;
      if(selectedStep===step&&target?.getAttribute('aria-pressed')==='true'){
        plot=plotGuide?.(tool)??null;
        if(plot){target=null;kind='plot-'+tool;}
        else if(tool==='harvest'){target=pick('#crop-countdown')??target;kind='growth';}
      }
    }else if(step<7){kind=['market','shop','inventory'][step-4]!;target=pick('#farm-actions [data-action='+kind+']')??pick('#farm-menu-toggle');}
    setHighlight(target);card.dataset.target=kind;
    const {w,h}=viewport();
    const anchor=plot??target?.getBoundingClientRect()??null;
    const cardRect=card.getBoundingClientRect(),cw=cardRect.width,ch=cardRect.height;
    const obstacleEls=[...document.querySelectorAll('#farm-hud,.farm-info,#farm-actions,#farm-menu-toggle,.touch-dpad,#touch-use,#farm-chat,.hud')].filter(visible);
    const obstacles=obstacleEls.map(el=>el.getBoundingClientRect());
    if(!anchor||anchor.width===0||anchor.height===0||anchor.bottom<0||anchor.top>h){
      arrow.hidden=ring.hidden=true;card.style.left='10px';card.style.top='66px';return;
    }
    const ax=(anchor.left+anchor.right)/2,ay=(anchor.top+anchor.bottom)/2,gap=18;
    const bottomObstacles=obstacleEls.filter(el=>el.matches('#farm-hud,.farm-info,.touch-dpad,#touch-use,#farm-chat')).map(el=>el.getBoundingClientRect().top);
    const clearTop=Math.min(anchor.top,...bottomObstacles)-ch-gap;
    const candidates=[
      {left:ax-cw/2,top:anchor.top-ch-gap,side:'top'},
      {left:anchor.left-cw-gap,top:ay-ch/2,side:'left'},
      {left:anchor.right+gap,top:ay-ch/2,side:'right'},
      {left:ax-cw/2,top:anchor.bottom+gap,side:'bottom'},
      {left:ax-12,top:anchor.top-ch-gap,side:'top'},
      {left:ax-cw+12,top:anchor.top-ch-gap,side:'top'},
      {left:ax-cw/2,top:clearTop,side:'top'},
      {left:ax-12,top:clearTop,side:'top'},
      {left:ax-cw+12,top:clearTop,side:'top'},
      {left:8,top:clearTop,side:'top'},
      {left:w-cw-8,top:clearTop,side:'top'}
    ].map((candidate,index)=>{
      const left=clamp(candidate.left,8,w-cw-8),top=clamp(candidate.top,58,h-ch-8);
      const rect=bounds(left,top,cw,ch);
      const overlap=obstacles.reduce((sum,o)=>sum+overlaps(rect,o),0)+overlaps(rect,anchor)*4;
      return {...candidate,left,top,rect,score:overlap*6+Math.abs(left-candidate.left)+Math.abs(top-candidate.top)+index*8};
    }).sort((a,b)=>a.score-b.score);
    const best=candidates[0]!;
    card.style.left=best.left+'px';card.style.top=best.top+'px';
    const cx=clamp(ax,best.left+8,best.left+cw-8),cy=clamp(ay,best.top+8,best.top+ch-8);
    let startX=cx,startY=cy;
    if(best.side==='top')startY=best.top+ch;
    else if(best.side==='bottom')startY=best.top;
    else if(best.side==='left')startX=best.left+cw;
    else startX=best.left;
    const endX=clamp(startX,anchor.left,anchor.right),endY=clamp(startY,anchor.top,anchor.bottom);
    const distance=Math.hypot(endX-startX,endY-startY);
    arrow.hidden=distance<6||overlaps(best.rect,anchor)>0;
    if(!arrow.hidden){const length=Math.min(distance,30),angle=Math.atan2(endY-startY,endX-startX);arrow.style.left=(endX-Math.cos(angle)*length)+'px';arrow.style.top=(endY-Math.sin(angle)*length)+'px';arrow.style.width=length+'px';arrow.style.transform='rotate('+angle+'rad)';}
    ring.hidden=!plot;
    if(plot){ring.style.left=plot.left+'px';ring.style.top=plot.top+'px';ring.style.width=plot.width+'px';ring.style.height=plot.height+'px';}
  };
  const request=()=>{if(!frame)frame=requestAnimationFrame(sync);};
  const selected=()=>{const state=getState();if(state.active&&state.step<4){selectedStep=state.step;request();}};
  const click=(event:MouseEvent)=>{
    const target=event.target instanceof Element?event.target.closest('[data-tool],[data-select-hoe],[data-select-seed]'):null;
    const step=getState().step;if(target&&step<4&&(target.getAttribute('data-tool')===tools[step]||step===0&&target.hasAttribute('data-select-hoe')||step===1&&target.hasAttribute('data-select-seed')))selected();
  };
  const key=(event:KeyboardEvent)=>{const step=getState().step;if(step<4&&event.code==='Digit'+(step+1)&&!event.repeat&&panel.hidden&&document.querySelector<HTMLElement>('#account-modal')?.hidden)selected();};
  document.addEventListener('click',click,true);document.addEventListener('keydown',key,true);
  window.addEventListener('resize',request);document.addEventListener('scroll',request,true);
  const observer=new MutationObserver(request);
  for(const el of [panel,content,document.querySelector('#farm-hud'),document.querySelector('#account-modal')])if(el)observer.observe(el,el===panel||el.id==='account-modal'?{childList:true,attributes:true,attributeFilter:['hidden','data-mode']}:{childList:true,subtree:true});
  const resize=new ResizeObserver(request);resize.observe(card);
  return { refresh(){
    request();
    if(getState().active&&timer===undefined)timer=window.setInterval(request,160);
    else if(!getState().active&&timer!==undefined){window.clearInterval(timer);timer=undefined;}
  },destroy(){if(timer!==undefined)window.clearInterval(timer);if(frame)cancelAnimationFrame(frame);observer.disconnect();resize.disconnect();window.removeEventListener('resize',request);document.removeEventListener('scroll',request,true);document.removeEventListener('click',click,true);document.removeEventListener('keydown',key,true);detach();stop();arrow.remove();ring.remove();}};
}
