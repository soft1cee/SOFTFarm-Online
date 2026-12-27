import { CROPS, cropName, growthRate, type CropId, type CropStage } from '../simulation/farming';
import { growthClock, growthRemaining } from '../simulation/rain';

/** No account identifiers or other-player data are retained in the PiP projection. */
export type MiniPlot={col:number;row:number;plantedAt:number|null;wateredAt:number|null;cropId:string|null;cropLevel?:number|null;plantedBy?:string;growthRate?:number};
export type MiniFarmCrop={key:string;map:'home'|'coop';crop:CropId;level:number;col:number;row:number;wateredAt:number|null;workMs:number};
export type MiniFarmView={crops:MiniFarmCrop[];coopVisible:boolean};
export function projectMiniFarm(owner:string,home:Iterable<MiniPlot>,coop:Iterable<MiniPlot>|null,duration:(id:CropId,level:number)=>number):MiniFarmView {
  const crops:MiniFarmCrop[]=[];
  const add=(plots:Iterable<MiniPlot>,map:'home'|'coop')=>{
    for(const p of plots){
      if(p.plantedAt===null||!Number.isFinite(p.plantedAt)||!Number.isInteger(p.col)||!Number.isInteger(p.row))continue;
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
const optionalArt=import.meta.glob('../world/cropArtwork.ts',{eager:true}) as Record<string,{cropArtSvgUri?:(crop:CropId,frame:number)=>string;cropArtFrame?:(stage:CropStage,watered:boolean,progress:number)=>number|null}>;
const cropArt=optionalArt['../world/cropArtwork.ts'];
function cropThumbnail(crop:MiniFarmCrop,status:ReturnType<typeof miniCropStatus>):string{
  if(cropArt?.cropArtSvgUri&&cropArt.cropArtFrame){
    const frame=cropArt.cropArtFrame(status.stage,crop.wateredAt!==null,status.progress);
    if(frame!==null)return '<img src="'+cropArt.cropArtSvgUri(crop.crop,frame)+'" alt="" width="32" height="40">';
  }
  // A Document PiP about:blank document may block an external SVG <use>.
  // Keep fallback artwork local and use exact stage sprites whenever available.
  const icons:Record<CropId,string>={potato:'🥔',carrot:'🥕',turnip:'🥬',tomato:'🍅',pumpkin:'🎃'};
  return '<span class="mini-fallback-art" aria-hidden="true">'+icons[crop.crop]+'</span>';
}
const duration=(ms:number)=>{const s=Math.max(0,Math.ceil(ms/1000));return s>=3600?Math.floor(s/3600)+' ชม. '+Math.floor(s%3600/60)+' นาที':s>=60?Math.floor(s/60)+' นาที '+String(s%60).padStart(2,'0')+' วิ':s+' วิ';};
const CSS=`
:root{font-family:system-ui,sans-serif;color:#fff0ce;background:#1e3227;color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-width:0}
.mini-farm{display:grid;gap:10px;padding:12px;background:linear-gradient(145deg,#354f36,#1e3327);min-height:100vh;align-content:start}
.mini-title{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mini-title div{min-width:0}.mini-title h1{font-size:16px;line-height:1.2;margin:0;color:#f6d491}.mini-title p{font-size:10px;color:#cddfbc;margin:4px 0 0}
.mini-title button{font:inherit;color:#fff1cd;background:#725039;border:1px solid #d2b472;border-radius:8px;padding:7px 9px;cursor:pointer;font-size:11px;min-height:34px;white-space:nowrap}
.mini-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
.mini-summary div{display:grid;gap:2px;padding:8px 4px;border:1px solid #b1c98e44;border-radius:9px;background:#223b2b;text-align:center}
.mini-summary strong{font-size:19px;color:#ffe397}.mini-summary span{font-size:10px;color:#d2e4c1}
.mini-summary .ready strong{color:#bce99c}.mini-summary .dry strong{color:#ffcc91}
.mini-map-title{font-size:12px;color:#eccc8b;font-weight:800;margin:1px 0 5px}.mini-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:6px}
.mini-crop{display:grid;grid-template-columns:37px minmax(0,1fr);align-items:center;gap:5px;padding:7px;border:1px solid #c7a46b50;border-radius:8px;background:#203a2b;min-width:0}
.mini-crop.ready{border-color:#a6d078a0;background:#3a5834}.mini-crop.dry{border-color:#c4a36b8c;background:#493e30}
.mini-art{width:37px;height:42px;display:grid;place-items:center;border:1px solid #bd9a5f77;background:#775739;border-radius:6px}
.mini-fallback-art{font-size:24px}.mini-art svg,.mini-art img{object-fit:contain;image-rendering:pixelated;max-width:34px;max-height:40px}
.mini-crop b{font-size:11px;color:#fff0d0;line-height:1.25;overflow-wrap:anywhere}.mini-crop small{font-size:10px;color:#cfe1c1;display:block}.mini-crop.ready small{color:#d5f6b7}.mini-crop.dry small{color:#ffcf9b}
.mini-progress{grid-column:1/-1;border-radius:6px;height:4px;background:#182e21;overflow:hidden}.mini-progress span{height:100%;display:block;background:#9eca6f}.mini-crop.dry .mini-progress span{background:#d7ae70}
.mini-empty{border:1px dashed #b8a27288;border-radius:10px;color:#e6d6b0;padding:14px;text-align:center;font-size:12px}
.mini-note{font-size:10px;color:#c9dbbb;text-align:center;margin:0}
`;
type DocPiP={window:Window|null;requestWindow:(options:{width:number;height:number})=>Promise<Window>};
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
    const description=document.createElement('p');description.textContent='ดูพืชที่คุณปลูกและเวลาพร้อมเก็บเกี่ยวเท่านั้น ไม่สามารถสั่งเก็บเกี่ยวจากหน้าต่างลอย';
    const auto=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='mini-farm-auto';checkbox.checked=this.auto;checkbox.disabled=!this.supported();
    auto.append(checkbox,'ลองเปิดอัตโนมัติเมื่อสลับหน้าต่างและเบราว์เซอร์อนุญาต');
    checkbox.onchange=()=>{this.auto=checkbox.checked;try{localStorage.setItem(prefKey,this.auto?'on':'off');}catch{/* No persistence. */}this.say(this.auto?'เปิดการลองอัตโนมัติแล้ว · หากไม่ได้ ให้กดเปิดก่อน Alt+Tab':'ปิดการลองอัตโนมัติแล้ว');};
    const note=document.createElement('p');note.className='mini-farm-note';note.textContent=this.supported()?'การสลับหน้าต่างอย่างเดียวอาจไม่มีสิทธิ์เปิด PiP อัตโนมัติ วิธีที่แน่นอนคือกดเปิดก่อน Alt+Tab':'เบราว์เซอร์นี้ไม่รองรับหน้าต่างลอยแบบ HTML · ดูแบบย่อในหน้านี้ได้';
    const launch=document.createElement('button');launch.id='mini-farm-open';launch.type='button';launch.textContent=this.supported()?'เปิดหน้าต่างลอย':'ดูมินิฟาร์มในหน้านี้';launch.onclick=()=>{if(this.supported())void this.open(true);else this.openInline(section);};
    this.status=document.createElement('p');this.status.id='mini-farm-status';this.status.setAttribute('role','status');section.append(title,description,auto,note,launch,this.status);host.append(section);
  }
  private render(root:HTMLElement,view:MiniFarmView):void{
    const now=Date.now(),doc=root.ownerDocument;
    const counts={ready:0,growing:0,dry:0};
    const states=view.crops.map(c=>{const status=miniCropStatus(c,now);counts[status.state]++;return {crop:c,status};});
    const summary=root.querySelector<HTMLElement>('.mini-summary')!;
    for(const key of ['ready','growing','dry'] as const)summary.querySelector<HTMLElement>('.'+key+' strong')!.textContent=String(counts[key]);
    const content=root.querySelector<HTMLElement>('.mini-content')!;
    const old=new Map(Array.from(content.querySelectorAll<HTMLElement>('[data-mini-key]')).map(card=>[card.dataset.miniKey!,card]));
    const fragment=doc.createDocumentFragment();
    for(const map of ['home','coop'] as const){
      const rows=states.filter(row=>row.crop.map===map).sort((a,b)=>a.crop.row-b.crop.row||a.crop.col-b.crop.col);
      if(!rows.length)continue;
      const section=doc.createElement('section'),title=doc.createElement('div'),grid=doc.createElement('div');
      title.className='mini-map-title';title.textContent=map==='home'?'ฟาร์มของคุณ':'Co-op · พืชของคุณ';grid.className='mini-grid';
      for(const {crop,status} of rows){
        const card=old.get(crop.key)??doc.createElement('article');card.className='mini-crop '+status.state;card.dataset.miniKey=crop.key;
        const frameKey=crop.crop+':'+crop.level+':'+status.stage+':'+(cropArt?.cropArtFrame?.(status.stage,crop.wateredAt!==null,status.progress)??status.stage);
        if(card.dataset.frame!==frameKey){
          card.dataset.frame=frameKey;
          card.innerHTML='<span class="mini-art">'+cropThumbnail(crop,status)+'</span><div><b>'+cropName(crop.crop)+' Lv.'+crop.level+'</b><small></small></div><div class="mini-progress"><span></span></div>';
        }
        card.querySelector('small')!.textContent=status.state==='ready'?'พร้อมเก็บเกี่ยว':status.state==='dry'?'รอรดน้ำ':duration(status.remaining);
        card.querySelector<HTMLElement>('.mini-progress span')!.style.width=Math.round(status.progress*100)+'%';
        grid.append(card);
      }
      section.append(title,grid);fragment.append(section);
    }
    if(!states.length){const empty=doc.createElement('p');empty.className='mini-empty';empty.textContent='ยังไม่มีพืชที่คุณปลูก';fragment.append(empty);}
    content.replaceChildren(fragment);
  }
  private root(doc:Document,returnToGame:()=>void):HTMLElement{
    const root=doc.createElement('main');root.className='mini-farm';root.id='mini-farm-view';
    root.innerHTML='<header class="mini-title"><div><h1>🌱 SOFTFarm · มินิฟาร์ม</h1><p>เฉพาะพืชที่คุณปลูก · ดูอย่างเดียว</p></div><button type="button" id="mini-farm-return">กลับเข้าเกม</button></header><div class="mini-summary"><div class="ready"><strong>0</strong><span>พร้อมเก็บ</span></div><div class="growing"><strong>0</strong><span>กำลังโต</span></div><div class="dry"><strong>0</strong><span>รอรดน้ำ</span></div></div><div class="mini-content"></div><p class="mini-note">เวลาอ้างอิงข้อมูลล่าสุดที่เกมมี · เก็บเกี่ยวในตัวเกมหลัก</p>';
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
      const win=await handle.requestWindow({width:380,height:430});
      if(this.destroyed||!this.read()){win.close();return;}
      this.pip=win;win.document.title='SOFTFarm · มินิฟาร์ม';win.document.documentElement.lang='th';
      const style=win.document.createElement('style');style.textContent=CSS;win.document.head.append(style);
      const root=this.root(win.document,()=>{window.focus();this.close();});win.document.body.replaceChildren(root);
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
