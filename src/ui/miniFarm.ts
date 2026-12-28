import { CROPS, cropName, growthRate, type CropId, type CropStage } from '../simulation/farming';
import { growthClock, growthRemaining } from '../simulation/rain';
import { cropArtwork,cropArtFrame,type CropArtFrame } from '../world/cropArtwork';
import { isGardenTile,plotTile } from '../world/valley';

/** No account identifiers or other-player data are retained in the PiP projection. */
export type MiniPlot={col:number;row:number;plantedAt:number|null;wateredAt:number|null;cropId:string|null;cropLevel?:number|null;plantedBy?:string;growthRate?:number};
export type MiniFarmCrop={key:string;map:'home'|'coop';crop:CropId;level:number;col:number;row:number;wateredAt:number|null;workMs:number};
export type MiniFarmView={crops:MiniFarmCrop[];coopVisible:boolean};
export function projectMiniFarm(owner:string,home:Iterable<MiniPlot>,coop:Iterable<MiniPlot>|null,duration:(id:CropId,level:number)=>number):MiniFarmView {
  const crops:MiniFarmCrop[]=[];
  const add=(plots:Iterable<MiniPlot>,map:'home'|'coop')=>{
    for(const p of plots){
      if(p.plantedAt===null||!Number.isFinite(p.plantedAt)||!isGardenTile(p.col,p.row))continue;
      // Legacy home plots without a plantedBy field belong to the map owner;
      // remote co-op plots are never inferred or shown without explicit ownership.
      if(p.plantedBy? p.plantedBy!==owner : map==='coop')continue;
      if(!CROPS.some(c=>c.id===p.cropId))continue;
      const crop=p.cropId as CropId,level=Math.max(1,Math.min(5,Math.trunc(p.cropLevel??1)));
      const workMs=duration(crop,level)/growthRate(p as Parameters<typeof growthRate>[0]);
      if(!Number.isFinite(workMs)||workMs<=0)continue;
      crops.push({key:map+':'+p.col+','+p.row,map,crop,level,col:p.col,row:p.row,wateredAt:typeof p.wateredAt==='number'&&Number.isFinite(p.wateredAt)?p.wateredAt:null,workMs});
    }
  };
  if(owner){add(home,'home');if(coop)add(coop,'coop');}
  return {crops,coopVisible:!!coop};
}
export function miniCropStatus(crop:MiniFarmCrop,now:number):{state:'dry'|'growing'|'ready';stage:CropStage;progress:number;remaining:number}{
  if(crop.wateredAt===null)return {state:'dry',stage:'seed',progress:0,remaining:0};
  const elapsed=growthClock(now)-growthClock(crop.wateredAt);
  const progress=Math.max(0,Math.min(1,elapsed/crop.workMs));
  const remaining=growthRemaining(crop.wateredAt,crop.workMs,now);
  return {state:remaining<=0?'ready':'growing',stage:remaining<=0?'ready':progress>=.55?'growing':progress>=.2?'sprout':'seed',progress,remaining};
}
type MiniVisual={crop:MiniFarmCrop;status:ReturnType<typeof miniCropStatus>;frame:CropArtFrame};
const svgNS='http://www.w3.org/2000/svg';
const statusName={ready:'พร้อมเก็บเกี่ยว',dry:'ต้องรดน้ำ',growing:'กำลังเติบโต'} as const;
function svgEl<K extends keyof SVGElementTagNameMap>(doc:Document,tag:K,attrs:Record<string,string|number>={}):SVGElementTagNameMap[K]{
  const el=doc.createElementNS(svgNS,tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
  return el;
}
function rect(doc:Document,parent:SVGElement,x:number,y:number,w:number,h:number,color:string,opacity=1){
  parent.append(svgEl(doc,'rect',{x,y,width:w,height:h,fill:color,opacity}));
}
/** Render only the crops themselves. Visual tile deltas retain the
 * spatial arrangement and gaps, without drawing a map, soil or empty tiles. */
function fieldPicture(doc:Document,rows:MiniVisual[],map:'home'|'coop'):SVGSVGElement {
  const physical=rows.map(r=>({...r,tile:plotTile(r.crop.col,r.crop.row)})).sort((a,b)=>a.tile.y-b.tile.y||a.tile.x-b.tile.x);
  const cols=physical.map(r=>r.tile.x),ys=physical.map(r=>r.tile.y);
  const minCol=Math.min(...cols),maxCol=Math.max(...cols),minRow=Math.min(...ys),maxRow=Math.max(...ys);
  const spanX=maxCol-minCol+1,spanY=maxRow-minRow+1;
  // Keep only the padding needed for crop artwork extending above its tile.
  const padX=4,padY=16;
  const w=spanX*32+padX*2,h=spanY*32+padY*2;
  const svg=svgEl(doc,'svg',{viewBox:'0 0 '+w+' '+h,role:'img',class:'mini-field','aria-label':map==='home'?'ภาพแปลงพืชของฉัน':'ภาพแปลงพืชของฉันใน Co-op','shape-rendering':'crispEdges','data-min-col':minCol,'data-min-row':minRow,'data-cell-size':32});
  // The identical cropArtwork geometry and root (16,28) render on its actual
  // tile center. Crop layers paint in row order, like the main map.
  for(const {crop,status,frame,tile:physicalTile} of physical){
    const x=padX+(physicalTile.x-minCol)*32,y=padY+(physicalTile.y-minRow)*32;
    const tile=svgEl(doc,'g',{class:'mini-crop '+status.state,'data-mini-key':crop.key,'data-frame':frame,'data-col':physicalTile.x,'data-row':physicalTile.y,'data-logical-col':crop.col,'data-logical-row':crop.row,'data-crop':crop.crop,transform:'translate('+x+' '+y+')'});
    const title=svgEl(doc,'title');title.textContent=cropName(crop.crop)+' Lv.'+crop.level+' · '+statusName[status.state];tile.append(title);
    const art=svgEl(doc,'g',{'class':'mini-art',transform:'translate(0 -12)','aria-hidden':'true'});
    for(const run of cropArtwork(crop.crop,frame))rect(doc,art,run.x,run.y,run.w,1,'#'+run.color.toString(16).padStart(6,'0'),run.alpha);
    tile.append(art);
    svg.append(tile);
  }
  return svg;
}
const CSS=`
:root{font-family:system-ui,sans-serif;color:#fff0ce;background:#1e3227;color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-width:0}
.mini-farm{display:grid;gap:10px;padding:12px;background:linear-gradient(145deg,#354f36,#1e3327);min-height:100vh;align-content:start}
.mini-title{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mini-title div{min-width:0}.mini-title h1{font-size:16px;line-height:1.2;margin:0;color:#f6d491}.mini-title p{font-size:10px;color:#cddfbc;margin:4px 0 0}
.mini-title button{font:inherit;color:#fff1cd;background:#725039;border:1px solid #d2b472;border-radius:8px;padding:7px 9px;cursor:pointer;font-size:11px;min-height:34px;white-space:nowrap}
.mini-content{display:grid;gap:10px;min-width:0}
.mini-map{display:grid;gap:6px;min-width:0;padding:7px;background:#284635;border:1px solid #c9b07865;border-radius:11px;box-shadow:0 4px 9px #14291c66}
.mini-map-title{display:flex;align-items:center;gap:6px;font-size:12px;color:#f5d796;font-weight:800;margin:0 2px}
.mini-map-title::before{content:'';display:inline-block;width:7px;height:7px;border-radius:1px;background:#a7c976;box-shadow:2px -2px 0 #688d50}
.mini-field{background:#243c2e;border:1px solid #a7b88b30;border-radius:6px;width:100%;height:auto;max-height:270px;display:block;image-rendering:pixelated;overflow:hidden}
.mini-content:has(.mini-map:nth-child(2)) .mini-field{max-height:146px}
 /* Document PiP: remove all redundant cards and keep only crop artwork.
    The browser owns the OS window surface; CSS cannot make it transparent to other apps. */
 html.mini-pip-document,body.mini-pip-document{background:transparent;overflow:hidden}
 .mini-farm.mini-farm-compact{position:relative;display:flex;flex-direction:column;justify-content:center;gap:0;padding:2px;background:transparent;width:100%;height:100vh;min-height:0;overflow:hidden}
 .mini-farm-compact .mini-title{position:absolute;right:3px;top:3px;z-index:1;opacity:0;transition:opacity .15s}
 .mini-farm-compact .mini-title div{display:none}
 .mini-farm-compact:hover .mini-title,.mini-farm-compact:focus-within .mini-title{opacity:1}
 .mini-farm-compact .mini-title button{border-radius:5px;padding:2px 5px;min-height:20px;font-size:10px}
 .mini-farm-compact .mini-content{display:flex;gap:2px;flex:1;min-height:0;align-items:center;justify-content:center;overflow:hidden}
 .mini-farm-compact .mini-map{display:flex;align-items:center;justify-content:center;flex:1;min-height:0;height:100%;max-width:100%;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none}
 .mini-farm-compact .mini-map-title{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .mini-farm-compact .mini-field,.mini-farm-compact .mini-content:has(.mini-map:nth-child(2)) .mini-field{background:transparent;border:0;border-radius:0;max-height:100%;width:100%;height:100%;object-fit:contain}
 .mini-farm-compact .mini-empty{background:transparent;border:0;padding:4px;font-size:11px}

.mini-empty{border:1px dashed #b8a27288;border-radius:10px;color:#e6d6b0;padding:28px 10px;text-align:center;font-size:12px;background:#294738}
.mini-empty svg{display:block;margin:0 auto 10px;width:104px;height:65px}
`;
type DocPiP={window:Window|null;requestWindow:(options:{width:number;height:number;preferInitialWindowPlacement?:boolean})=>Promise<Window>};
const api=():DocPiP|undefined=>(window as Window&{documentPictureInPicture?:DocPiP}).documentPictureInPicture;
const prefKey='softfarm.miniFarm.auto.v1';
export class MiniFarmPiP {
  private pip?:Window;
  private inline?:HTMLElement;
  private inlineTimer?:number;
  private timer?:number;
  private opening=false;
  private destroyed=false;
  private status?:HTMLElement;
  private auto=false;
  constructor(private readonly read:()=>MiniFarmView|null){
    try{this.auto=localStorage.getItem(prefKey)==='on';}catch{/* Local-only preference. */}
    window.addEventListener('blur',this.maybeAuto);
    document.addEventListener('visibilitychange',this.onVisibility);
    window.addEventListener('pagehide',this.close);
  }
  private say(message:string){if(this.status?.isConnected)this.status.textContent=message;}
  private supported(){return typeof api()?.requestWindow==='function';}
  private onVisibility=()=>{if(document.hidden)this.maybeAuto();};
  private maybeAuto=()=>{
    if(!this.auto||!this.supported()||this.pip||this.opening||this.destroyed)return;
    // A normal Alt+Tab does not create a browser user gesture. Never create
    // fake media, silent playback, permissions, or activation to bypass it.
    if(!navigator.userActivation?.isActive){this.say('เบราว์เซอร์ไม่ได้ให้สิทธิ์เปิดอัตโนมัติ กดเปิดหน้าต่างลอยก่อนสลับเกม');return;}
    void this.open(false);
  };
  mountSettings(host:HTMLElement):void{
    this.closeSettings();
    const section=document.createElement('section');section.id='mini-farm-settings';section.className='mini-farm-settings';
    const title=document.createElement('h3');title.textContent='🌱 มินิฟาร์ม';
    const description=document.createElement('p');description.textContent='ดูภาพแปลงพืชของตัวเองตามตำแหน่งที่ปลูกจริง พืชโตขึ้นตามเวลา แต่ต้องกลับเข้าเกมเพื่อรดน้ำหรือเก็บเกี่ยว';
    const auto=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='mini-farm-auto';checkbox.checked=this.auto;checkbox.disabled=!this.supported();
    auto.append(checkbox,'ลองเปิดอัตโนมัติเมื่อสลับหน้าต่างและเบราว์เซอร์อนุญาต');
    checkbox.onchange=()=>{this.auto=checkbox.checked;try{localStorage.setItem(prefKey,this.auto?'on':'off');}catch{/* No persistence. */}this.say(this.auto?'เปิดการลองอัตโนมัติแล้ว · หากไม่ได้ ให้กดเปิดก่อน Alt+Tab':'ปิดการลองอัตโนมัติแล้ว');};
    const note=document.createElement('p');note.className='mini-farm-note';note.textContent=this.supported()?'การสลับหน้าต่างอย่างเดียวอาจไม่มีสิทธิ์เปิด PiP อัตโนมัติ วิธีที่แน่นอนคือกดเปิดก่อน Alt+Tab':'เบราว์เซอร์นี้ไม่รองรับหน้าต่างลอยแบบ HTML · ดูแบบย่อในหน้านี้ได้';
    const launch=document.createElement('button');launch.id='mini-farm-open';launch.type='button';launch.textContent=this.supported()?'เปิดหน้าต่างลอย':'ดูมินิฟาร์มในหน้านี้';launch.onclick=()=>{if(this.supported())void this.open(true);else this.openInline(section);};
    this.status=document.createElement('p');this.status.id='mini-farm-status';this.status.setAttribute('role','status');section.append(title,description,auto,note,launch,this.status);host.append(section);
  }
  private render(root:HTMLElement,view:MiniFarmView):void{
    const now=Date.now(),doc=root.ownerDocument;
    const states:MiniVisual[]=view.crops.map(crop=>{
      const status=miniCropStatus(crop,now);
      return {crop,status,frame:cropArtFrame(status.stage,crop.wateredAt!==null,status.progress)??0};
    }).sort((a,b)=>a.crop.map.localeCompare(b.crop.map)||a.crop.row-b.crop.row||a.crop.col-b.crop.col);
    const content=root.querySelector<HTMLElement>('.mini-content')!;
    // Refresh only when the actual picture changes (growth frame, watering,
    // harvest or new planting). Timer does not repaint an unchanged field.
    const signature=JSON.stringify(states.map(({crop,status,frame})=>[crop.key,crop.crop,crop.level,status.state,frame]));
    if(content.dataset.signature===signature)return;
    content.dataset.signature=signature;
    const fragment=doc.createDocumentFragment();
    for(const map of ['home','coop'] as const){
      const rows=states.filter(row=>row.crop.map===map);
      if(!rows.length)continue;
      const section=doc.createElement('section'),title=doc.createElement('h2');
      section.className='mini-map';section.dataset.map=map;title.className='mini-map-title';title.textContent=map==='home'?'แปลงที่บ้าน':'แปลงของฉันใน Co-op';
      section.append(title,fieldPicture(doc,rows,map));fragment.append(section);
    }
    if(!states.length){
      const empty=doc.createElement('div');empty.className='mini-empty';empty.textContent='ยังไม่มีพืชที่ปลูกไว้';
      fragment.append(empty);
    }
    content.replaceChildren(fragment);
  }
  private root(doc:Document,returnToGame:()=>void):HTMLElement{
    const root=doc.createElement('main');root.className='mini-farm';root.id='mini-farm-view';
    root.innerHTML='<header class="mini-title"><div><h1>🌱 ฟาร์มของฉัน</h1><p>ภาพแปลงพืชตามตำแหน่งที่ปลูกจริง</p></div><button type="button" id="mini-farm-return">กลับเข้าเกม</button></header><div class="mini-content"></div>';
    root.querySelector<HTMLButtonElement>('#mini-farm-return')!.onclick=returnToGame;
    return root;
  }
  private async open(manual:boolean):Promise<void>{
    if(this.destroyed||this.opening)return;
    if(this.pip&&!this.pip.closed){this.say('หน้าต่างมินิฟาร์มเปิดอยู่แล้ว');return;}
    const handle=api(),initial=this.read();
    if(!handle||!initial){this.say('เปิดไม่ได้ในขณะนี้ กรุณากลับเข้าฟาร์มก่อน');return;}
    this.opening=true;
    try{
      // requestWindow is called directly from the trusted click, before any await.
      const win=await handle.requestWindow({width:240,height:180,preferInitialWindowPlacement:true});
      if(this.destroyed||!this.read()){win.close();return;}
      this.pip=win;win.document.title='SOFTFarm · มินิฟาร์ม';win.document.documentElement.lang='th';
      const style=win.document.createElement('style');style.textContent=CSS;win.document.head.append(style);
      const root=this.root(win.document,()=>{window.focus();this.close();});root.classList.add('mini-farm-compact');win.document.body.classList.add('mini-pip-document');win.document.documentElement.classList.add('mini-pip-document');win.document.body.replaceChildren(root);
      const tick=()=>{const view=this.read();if(!view||win.closed){this.close();return;}this.render(root,view);};
      win.addEventListener('pagehide',()=>{if(this.pip===win){if(this.timer!==undefined)win.clearInterval(this.timer);this.timer=undefined;this.pip=undefined;}},{once:true});
      tick();if(this.pip===win){this.timer=win.setInterval(tick,1000);this.say('เปิดมินิฟาร์มแล้ว สามารถสลับไปเกมอื่นได้');}
    }catch{this.say(manual?'เบราว์เซอร์ปฏิเสธหน้าต่างลอย กรุณาลองกดเปิดอีกครั้ง':'เปิดอัตโนมัติไม่ได้ กรุณากดเปิดหน้าต่างลอยก่อนสลับเกม');}
    finally{this.opening=false;}
  }
  private openInline(section:HTMLElement):void{
    this.closeSettings();const view=this.read();if(!view){this.say('กรุณากลับเข้าฟาร์มก่อน');return;}
    // Shadow DOM keeps the miniature styling local, even on browsers without Document PiP.
    const holder=document.createElement('div');holder.id='mini-farm-inline';const shadow=holder.attachShadow({mode:'open'});
    const style=document.createElement('style');style.textContent=CSS+' .mini-farm{min-height:0;border-radius:8px}';const root=this.root(document,()=>this.closeSettings());
    shadow.append(style,root);section.append(holder);this.inline=holder;
    const tick=()=>{const next=this.read();if(!next||!holder.isConnected||holder.closest('#shop-panel')?.hasAttribute('hidden')){this.closeSettings();return;}this.render(root,next);};
    tick();this.inlineTimer=window.setInterval(tick,1000);
  }
  closeSettings=()=>{if(this.inlineTimer!==undefined)window.clearInterval(this.inlineTimer);this.inlineTimer=undefined;this.inline?.remove();this.inline=undefined;};
  close=()=>{const win=this.pip;this.pip=undefined;if(win){if(this.timer!==undefined)win.clearInterval(this.timer);if(!win.closed)win.close();}this.timer=undefined;this.closeSettings();};
  destroy=()=>{this.destroyed=true;this.close();window.removeEventListener('blur',this.maybeAuto);document.removeEventListener('visibilitychange',this.onVisibility);window.removeEventListener('pagehide',this.close);};
}
