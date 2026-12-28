import { version as APP_VERSION } from '../../package.json';
import { fashionNames } from '../simulation/fashionEffects';
import { CROPS } from '../simulation/farming';
import type { AdminPlayer, FarmRepository } from '../services/farmRepository';
import './dashboard.css';
import { createFeedbackInbox } from './feedbackInbox';
import { startAdminOnlineActivity,stopAdminOnlineActivity } from './onlineActivity';

const NAV=[
  {group:'ภาพรวม',pages:[['overview','ภาพรวม','◈','สถิติและทางลัดของศูนย์ผู้ดูแล'],['online','ออนไลน์ / Log','●','สถานะผู้ใช้ออนไลน์และประวัติเข้าออก'],['players','ผู้เล่น','♟','ค้นหาและจัดการบัญชี เหรียญ และไอเทม'],['feedback','ความคิดเห็น','✉','แจ้งบั๊กและไอเดียจากผู้เล่น']]},
  {group:'ตั้งค่าเกม',pages:[['crops','พืชผล','🌱','จัดการราคาเมล็ด ผลผลิต และการเติบโต'],['tools','อุปกรณ์','⛏','จอบและอุปกรณ์ขโมยพืช'],['animals','ปศุสัตว์','🐓','จัดการสัตว์ อาหาร และผลิตผล'],['fishing','ตกปลา','🎣','จัดการอุปกรณ์และราคาปลา'],['houses','บ้าน','🏠','ค่าอัปเกรดบ้านแต่ละระดับ'],['characters','ตัวละคร','👤','จัดการราคาและการขายตัวละคร'],['fashion','กล่องสุ่ม','📦','ตั้งราคาและเปิด–ปิดขายกล่องสุ่มแฟชั่น']]}
];
let initialized=false;
let deactivate=()=>{},activate=()=>{};
export function suspendAdminDashboard():void{deactivate();}
export function setupAdminDashboard(repository:FarmRepository):void {
  if(initialized){activate();return;}
  initialized=true;
  const root=document.querySelector<HTMLElement>('#admin-dashboard')!;
  const header=root.querySelector('header')!;
  const cards=[...root.querySelectorAll<HTMLElement>('[data-section]')];
  const refreshSettings=root.querySelector<HTMLButtonElement>('#admin-refresh')!;
  const settingsStatus=root.querySelector<HTMLElement>('#admin-status')!;
  const sidebar=document.createElement('aside');sidebar.className='admin-sidebar';
  sidebar.innerHTML='<div class="admin-brand"><span>✿</span><div><b>SOFTFarm</b><small>Admin Console</small></div></div><nav aria-label="หมวดผู้ดูแล"></nav><label class="admin-mobile-nav"><span class="admin-sr-only">ไปยังหน้า</span><select aria-label="เลือกหน้า Admin"></select></label>';
  sidebar.querySelector('small')!.textContent='Admin Console · v'+APP_VERSION;
  const desktopNav=sidebar.querySelector('nav')!,mobileNav=sidebar.querySelector('select')!;
  const workspace=document.createElement('div');workspace.className='admin-workspace';workspace.append(header,settingsStatus);
  const headerActions=document.createElement('div');headerActions.className='admin-header-actions';headerActions.append(refreshSettings,header.querySelector('#admin-play-test')!,header.querySelector('#admin-logout')!);header.append(headerActions);
  const notice=document.createElement('p');notice.className='admin-notice';notice.setAttribute('role','status');notice.hidden=true;workspace.append(notice);
  let noticeTimer:number|undefined;
  const announce=(message:string)=>{notice.textContent=message;notice.hidden=false;window.clearTimeout(noticeTimer);noticeTimer=window.setTimeout(()=>{notice.hidden=true;},6000);};
  const pages=new Map<string,HTMLElement>();
  for(const group of NAV){
    const section=document.createElement('div');section.className='admin-nav-group';
    const caption=document.createElement('p');caption.textContent=group.group;section.append(caption);desktopNav.append(section);
    const optionGroup=document.createElement('optgroup');optionGroup.label=group.group;mobileNav.append(optionGroup);
    for(const [id,label,icon,desc] of group.pages){
      const page=document.createElement('section');page.className='admin-page';page.dataset.page=id;page.hidden=true;pages.set(id!,page);workspace.append(page);
      const button=document.createElement('button');button.type='button';button.dataset.page=id;button.innerHTML='<span aria-hidden="true"></span><span></span>';button.firstElementChild!.textContent=icon!;button.lastElementChild!.textContent=label!;section.append(button);
      const option=document.createElement('option');option.value=id!;option.textContent=label!;optionGroup.append(option);
      if(group.group==='ตั้งค่าเกม'){
        const heading=document.createElement('div');heading.className='admin-page-heading';
        heading.innerHTML='<div><h1></h1><p></p></div>';heading.querySelector('h1')!.textContent=label!;heading.querySelector('p')!.textContent=desc!;page.append(heading);
      }
    }
  }
  root.replaceChildren(sidebar,workspace);
  for(const card of cards)pages.get(card.dataset.section!)?.append(card);
  const feedbackInbox=createFeedbackInbox(pages.get('feedback')!);
  const overview=pages.get('overview')!;
  overview.innerHTML='<div class="admin-page-heading"><div><h1>ภาพรวม</h1><p>ติดตามภาพรวมของเกมและจัดการงานที่ใช้บ่อย</p></div><button type="button" data-refresh>รีเฟรช</button></div><p class="admin-feedback" data-overview-status role="status"></p><div class="admin-metrics" aria-label="สถิติรวม"></div><div class="admin-charts"><article><h2>สมาชิกใหม่ 7 วัน</h2><div class="admin-bars"></div></article><article><h2>ระดับผู้เล่น</h2><div class="admin-donut" role="img"></div><p class="admin-legend"></p></article></div><article class="admin-card"><h2>ทางลัด</h2><div class="admin-shortcuts"><button data-go="online">● <span>ผู้เล่นออนไลน์ / Log</span></button><button data-go="players">♟ <span>ค้นหาผู้เล่น</span></button><button data-go="crops">🌱 <span>ปรับเศรษฐกิจพืช</span></button></div></article>';
  // Frontend release notice is local-only, keyed by the same package version
  // displayed in the game. It neither reads nor writes player records.
  const release=document.createElement('article');release.className='admin-card admin-release';release.dataset.version=APP_VERSION;
  release.innerHTML='<div><small class="admin-release-label">เวอร์ชันเกมล่าสุด</small><h2></h2><p></p></div><button type="button">รับทราบ</button>';
  release.querySelector('h2')!.textContent='SOFTFarm v'+APP_VERSION;
  const changes=document.createElement('p');changes.className='admin-release-changes';changes.textContent='ปรับเวลาเก็บเกี่ยวตรงกับเซิร์ฟเวอร์ · ขุดดินและปลูกแบบชุด ตอบสนองไวขึ้น · แฟชั่น 50 แบบ · สวมหลายตำแหน่ง · เปิดกล่องสุ่มแบบป๊อปอัพ · บ้าน 10 ขั้นและขยายแมพด้านบน · ควบคุมการขายบ้าน · Co-op ผู้ดูแลและกริดไอเทม · ค้นหาและเพิ่มเพื่อน · พิมพ์จำนวนซื้อ · โรงงานแสดงตามคอกที่ปลดล็อก';release.firstElementChild!.append(changes);
  // Keep the requested public version but distinguish this deployment from
  // prior acknowledgements of the same version.
  const releaseId=APP_VERSION+'-20261228-field-clock';
  release.dataset.releaseId=releaseId;
  const releaseKey='softfarm.admin.release.seen';
  let seen=false;try{seen=localStorage.getItem(releaseKey)===releaseId;}catch{/* Browser local only. */}
  const updateRelease=()=>{release.classList.toggle('is-new',!seen);release.querySelector('p')!.textContent=seen?'รับทราบเวอร์ชันนี้แล้ว':'มีเวอร์ชันใหม่ · กรุณาตรวจสอบการเปลี่ยนแปลงของเกม';release.querySelector('button')!.hidden=seen;};
  release.querySelector('button')!.onclick=()=>{seen=true;try{localStorage.setItem(releaseKey,releaseId);}catch{/* Browser local only. */}updateRelease();};
  updateRelease();overview.querySelector('.admin-page-heading')!.after(release);
  const players=pages.get('players')!;
  const manager=document.createElement('article');manager.className='admin-player-manager';
  manager.innerHTML='<div class="admin-page-heading"><div><h1>จัดการผู้เล่น</h1><p>เลือกผู้เล่นหนึ่งคนเพื่อจัดการบัญชีและทรัพยากร</p></div><button type="button" data-players-refresh>รีเฟรช</button></div><label class="admin-search">ค้นหา Username<input type="search" placeholder="พิมพ์ชื่อผู้เล่น"></label><p class="admin-feedback" role="status"></p><div class="admin-player-editor" hidden></div><div class="admin-player-columns" aria-hidden="true"><span>ผู้เล่น</span><span>ระดับ</span><span>เหรียญ</span><span>สถานะ</span><span>จัดการ</span></div><div class="admin-player-list" aria-label="รายชื่อผู้เล่น"></div><div class="admin-pagination"><button type="button" data-prev>ก่อนหน้า</button><span data-page-count></span><button type="button" data-next>ถัดไป</button></div>';
  players.append(manager);
  let offset=0,search='',request=0,debounce:number|undefined,selected:string|undefined,activePage='overview';
  const feedback=manager.querySelector<HTMLElement>('.admin-feedback')!;
  const overviewStatus=overview.querySelector<HTMLElement>('[data-overview-status]')!;
  const list=manager.querySelector<HTMLElement>('.admin-player-list')!;
  const editor=manager.querySelector<HTMLElement>('.admin-player-editor')!;
  const prev=manager.querySelector<HTMLButtonElement>('[data-prev]')!,next=manager.querySelector<HTMLButtonElement>('[data-next]')!;
  const resetEditor=()=>{editor.hidden=true;editor.replaceChildren();selected=undefined;};
  const format=(value:number)=>Number(value).toLocaleString('th-TH');
  async function refresh():Promise<void>{
    const serial=++request,showPlayers=activePage==='players';
    const status=showPlayers?feedback:overviewStatus;
    status.textContent='กำลังโหลดข้อมูล…';
    if(showPlayers){prev.disabled=next.disabled=true;list.replaceChildren();list.setAttribute('aria-busy','true');}
    try{
      const data=await repository.adminOverview(showPlayers?search:'',showPlayers?offset:0);if(serial!==request||root.hidden)return;
      overview.querySelector('.admin-metrics')!.innerHTML=[['บัญชีทั้งหมด',data.total],['ฟาร์มระดับ 2 ขึ้นไป',data.levelled],['เหรียญรวมในฟาร์ม',data.gold],['สมาชิกใหม่ 7 วัน',data.days.reduce((n,d)=>n+d.count,0)]].map(([label,n])=>`<article><small>${label}</small><strong>${format(Number(n))}</strong></article>`).join('');
      const max=Math.max(1,...data.days.map(d=>d.count));
      overview.querySelector('.admin-bars')!.innerHTML=data.days.map(d=>`<div><b>${d.count}</b><i style="height:${Math.max(3,d.count/max*100)}px"></i><small>${d.day.slice(5)}</small></div>`).join('');
      const ratio=data.total?Math.min(100,Math.round(data.levelled/data.total*100)):0;
      const donut=overview.querySelector<HTMLElement>('.admin-donut')!;donut.style.setProperty('--ratio',ratio+'%');donut.setAttribute('aria-label',`${ratio}% ของบัญชีมีฟาร์ม Lv.2+`);donut.textContent=ratio+'%';
      overview.querySelector('.admin-legend')!.textContent=`Lv.2+ ${data.levelled} บัญชี · อื่น ๆ ${Math.max(0,data.total-data.levelled)}`;
      if(showPlayers){
        list.replaceChildren();
        for(const player of data.players){
          const row=document.createElement('div');row.className='admin-player-row';
          const name=document.createElement('b');name.textContent=player.username;
          if(player.staff){const role=document.createElement('small');role.className='admin-badge';role.textContent='Staff';name.append(role);}
          const level=document.createElement('span');level.className='admin-player-level';level.textContent='Lv. '+(player.snapshot.level??1);
          const gold=document.createElement('span');gold.className='admin-player-gold';gold.textContent='🪙 '+format(player.snapshot.gold??0);
          const status=document.createElement('span');const banned=!!player.banned_until&&new Date(player.banned_until)>new Date();status.className='admin-player-status '+(banned?'is-suspended':'is-active');status.textContent=banned?'ระงับ':'ใช้งานได้';
          const edit=document.createElement('button');edit.type='button';edit.textContent='จัดการ';edit.setAttribute('aria-label','จัดการ '+player.username);edit.onclick=()=>editPlayer(player);
          row.append(name,level,gold,status,edit);list.append(row);
        }
        if(!data.players.length){const empty=document.createElement('p');empty.className='admin-empty';empty.textContent=offset?'ไม่มีผู้เล่นในหน้านี้ กลับไปหน้าก่อนหน้าได้':search?'ไม่พบชื่อผู้เล่นที่ค้นหา':'ยังไม่มีผู้เล่น';list.append(empty);}
        prev.disabled=offset===0;next.disabled=data.players.length<50;
        manager.querySelector('[data-page-count]')!.textContent=`หน้า ${Math.floor(offset/50)+1} · ${data.players.length} รายการ`;
        list.setAttribute('aria-busy','false');feedback.textContent='';
      }else{overviewStatus.textContent='ข้อมูลล่าสุด '+new Date().toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});}
    }catch(error){
      if(serial!==request||root.hidden)return;
      status.textContent='โหลดไม่สำเร็จ · '+String((error as {message?:string}).message??error)+' · กดรีเฟรชเพื่อลองใหม่';
      if(showPlayers){prev.disabled=offset===0;list.setAttribute('aria-busy','false');}
    }
  }
  function editPlayer(p:AdminPlayer):void{
    selected=p.id;editor.hidden=false;
    editor.innerHTML='<div class="admin-editor-heading"><div><small>กำลังจัดการ</small><h2 tabindex="-1"></h2><p data-player-summary></p></div><button type="button" data-close>ปิด</button></div><div class="admin-editor-grid"><section><h3>เหรียญ</h3><form data-gold><label>เพิ่ม / ลดเหรียญ<input type="number" step="1" required placeholder="เช่น 500 หรือ -100"></label><button type="submit">ปรับเหรียญ</button></form></section><section><h3>ไอเทม</h3><form data-item><label>ประเภทไอเทม<select required></select></label><label>จำนวน<input type="number" min="1" max="1000000" step="1" required placeholder="1"></label><div class="admin-item-actions"><button type="submit" value="add">เพิ่ม</button><button type="submit" value="remove">นำออก</button></div></form></section></div><details class="admin-danger-zone"><summary>สิทธิ์และการจัดการบัญชี</summary><p>เปลี่ยนสิทธิ์ ระงับบัญชี หรือดำเนินการที่มีผลถาวร</p><div class="admin-account-actions"><button type="button" data-staff></button><button type="button" data-ban></button><button type="button" data-reset>รีเซ็ตฟาร์ม</button><button type="button" data-delete>ลบบัญชีผู้เล่น</button></div></details><p class="admin-editor-feedback" role="status"></p>';
    editor.querySelector('h2')!.textContent=p.username;
    editor.querySelector('[data-player-summary]')!.textContent=`Lv. ${p.snapshot.level??1} · 🪙 ${format(p.snapshot.gold??0)} · บ้าน Lv. ${p.snapshot.houseLevel??1}`;
    editor.querySelector<HTMLButtonElement>('[data-close]')!.onclick=resetEditor;
    editor.querySelector<HTMLElement>('h2')!.focus();editor.scrollIntoView({block:'nearest',behavior:'smooth'});
    const select=editor.querySelector('select')!;
    const items=[...CROPS.flatMap(c=>[...Array.from({length:5},(_,i)=>['seed:'+c.id+'-lv'+(i+1),c.name+' เมล็ด Lv.'+(i+1)]),['item:'+c.id,c.name],['item:crop-thief-'+c.id,'ที่ขโมย'+c.name]]),
      ...[['fish-carp','ปลาตะเพียน'],['fish-snakehead','ปลาช่อน'],['fish-tilapia','ปลาทับทิม'],['wooden-rod','เบ็ดตกปลาไม้'],['fishing-bait','เหยื่อตกปลา'],['shop-coupon','บัตรส่วนลด 10%'],...Object.entries(fashionNames),['santa-hat','Santa hat'],['egg','ไข่'],['bacon','เบคอน'],['milk','นมวัว'],['chicken-feed','อาหารไก่'],['pig-feed','อาหารหมู'],['cow-feed','อาหารวัว']].map(([id,label])=>['item:'+id,label!]),
      ...[['stone','จอบหิน'],['iron','จอบเหล็ก'],['diamond','จอบเพชร']].map(([id,label])=>['hoe:'+id,label!])];
    for(const [prefix,label] of [['seed:','เมล็ด'],['hoe:','จอบ'],['item:','ผลผลิต / ไอเทม']]){const group=document.createElement('optgroup');group.label=label!;for(const [id,name] of items.filter(([id])=>id?.startsWith(prefix!))){const option=document.createElement('option');option.value=id!;option.textContent=name!;group.append(option);}select.append(group);}
    const run=async(fn:()=>Promise<unknown>)=>{const buttons=[...editor.querySelectorAll<HTMLButtonElement>('button')],result=editor.querySelector<HTMLElement>('.admin-editor-feedback')!;buttons.forEach(b=>b.disabled=true);result.textContent='กำลังบันทึก…';try{await fn();announce('บันทึกข้อมูลผู้เล่นแล้ว');if(selected===p.id)resetEditor();if(activePage==='players'&&!root.hidden)await refresh();}catch(error){result.textContent=String((error as {message?:string}).message??error);result.className='admin-editor-feedback is-error';}finally{buttons.forEach(b=>b.disabled=false);}};
    const roleButton=editor.querySelector<HTMLButtonElement>('[data-staff]')!;
    roleButton.textContent=p.staff?'ถอดสิทธิ์ Staff':'ให้สิทธิ์ Staff';
    roleButton.onclick=()=>{if(window.confirm((p.staff?'ถอดสิทธิ์ Staff จาก ':'ให้สิทธิ์ Staff แก่ ')+p.username+'?'))void run(()=>repository.setStaff(p.id,!p.staff));};
    editor.querySelector<HTMLFormElement>('[data-item]')!.onsubmit=e=>{
      e.preventDefault();
      const qty=Number(editor.querySelector<HTMLInputElement>('[data-item] input[type=number]')!.value);
      const remove=(e.submitter as HTMLButtonElement|null)?.value==='remove';
      void run(()=>repository.adjustItem(p.id,select.value,remove?-qty:qty));
    };
    editor.querySelector<HTMLFormElement>('[data-gold]')!.onsubmit=e=>{e.preventDefault();void run(()=>repository.adjustPlayerGold(p.username,Number(editor.querySelector<HTMLInputElement>('[data-gold] input')!.value)));};
    for(const [selector,remove] of [['[data-reset]',false],['[data-delete]',true]] as const){
      editor.querySelector<HTMLButtonElement>(selector)!.onclick=()=>{
        const dialog=document.createElement('dialog');
        dialog.className='admin-confirm-player';
        dialog.setAttribute('aria-labelledby','admin-confirm-title');
        dialog.innerHTML=`<form><h2 id="admin-confirm-title">${remove?'ลบบัญชีผู้เล่น':'รีเซ็ตฟาร์ม'}</h2>
          <p>${remove?'บัญชีและฟาร์มจะถูกลบถาวร':'ความคืบหน้าฟาร์มจะกลับเป็นค่าเริ่มต้น'}</p>
          <label>พิมพ์ชื่อผู้เล่น <strong></strong><input required autocomplete="off" spellcheck="false" autofocus></label>
          <p role="alert"></p><footer><button type="button">ยกเลิก</button><button type="submit" disabled>ยืนยัน</button></footer></form>`;
        dialog.querySelector('strong')!.textContent=p.username;
        const field=dialog.querySelector('input')!,confirm=dialog.querySelector<HTMLButtonElement>('button[type=submit]')!;
        const cancel=dialog.querySelector<HTMLButtonElement>('button[type=button]')!;
        cancel.onclick=()=>dialog.close();
        dialog.addEventListener('close',()=>dialog.remove(),{once:true});
        dialog.addEventListener('cancel',event=>{if(field.disabled)event.preventDefault();});
        field.oninput=()=>{confirm.disabled=field.value!==p.username;};
        dialog.querySelector('form')!.onsubmit=async event=>{
          event.preventDefault();
          if(field.disabled||field.value!==p.username)return;
          field.disabled=confirm.disabled=cancel.disabled=true;
          try{
            await repository.adminRestart(p.id,remove,field.value);
            dialog.close();resetEditor();
            announce(remove?'ลบบัญชีแล้ว':'รีเซ็ตฟาร์มแล้ว');
            await refresh();
          }catch(error){
            dialog.querySelector('[role=alert]')!.textContent=String((error as Error).message??error);
            field.disabled=confirm.disabled=cancel.disabled=false;
            field.focus();
          }
        };
        document.body.append(dialog);
        dialog.showModal();
        field.focus();
      };
    }
    const banned=!!p.banned_until&&new Date(p.banned_until)>new Date(),ban=editor.querySelector<HTMLButtonElement>('[data-ban]')!;
    ban.textContent=banned?'ยกเลิกระงับบัญชี':'ระงับบัญชี';ban.onclick=()=>{if(window.confirm(banned?'ยกเลิกระงับบัญชีนี้?':'ระงับบัญชีนี้?'))void run(()=>repository.adminAccount(p.id,!banned));};
  }
  const navigate=(id:string)=>{
    if(!pages.has(id))return;
    activePage=id;++request;window.clearTimeout(debounce);window.clearTimeout(noticeTimer);notice.hidden=true;resetEditor();
    for(const [key,page] of pages)page.hidden=key!==id;
    desktopNav.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{const current=b.dataset.page===id;b.classList.toggle('active',current);if(current)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    mobileNav.value=id;workspace.scrollTop=0;
    const settings=NAV[1]!.pages.some(([key])=>key===id);refreshSettings.hidden=!settings;settingsStatus.classList.toggle('admin-settings-hidden',!settings);
    if(id==='online')startAdminOnlineActivity(pages.get('online')!);else stopAdminOnlineActivity();
    if(id==='feedback')void feedbackInbox.refresh();else feedbackInbox.deactivate();
    if(id==='overview'||id==='players')void refresh();
  };
  desktopNav.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.onclick=()=>navigate(b.dataset.page!));
  mobileNav.onchange=()=>navigate(mobileNav.value);
  overview.querySelectorAll<HTMLButtonElement>('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go!));
  overview.querySelector<HTMLButtonElement>('[data-refresh]')!.onclick=()=>void refresh();
  manager.querySelector<HTMLButtonElement>('[data-players-refresh]')!.onclick=()=>{resetEditor();void refresh();};
  manager.querySelector<HTMLInputElement>('input[type=search]')!.oninput=e=>{search=(e.target as HTMLInputElement).value.trim();offset=0;resetEditor();++request;list.replaceChildren();prev.disabled=next.disabled=true;feedback.textContent='กำลังค้นหา…';window.clearTimeout(debounce);debounce=window.setTimeout(()=>void refresh(),250);};
  prev.onclick=()=>{offset=Math.max(0,offset-50);resetEditor();void refresh();};
  next.onclick=()=>{offset+=50;resetEditor();void refresh();};
  deactivate=()=>{feedbackInbox.deactivate();++request;window.clearTimeout(debounce);window.clearTimeout(noticeTimer);notice.hidden=true;resetEditor();list.replaceChildren();overview.querySelector('.admin-metrics')!.replaceChildren();overview.querySelector('.admin-bars')!.replaceChildren();overview.querySelector('.admin-legend')!.textContent='';overview.querySelector('.admin-donut')!.textContent='';overview.querySelector<HTMLElement>('.admin-donut')!.style.removeProperty('--ratio');overviewStatus.textContent='';feedback.textContent='';search='';offset=0;manager.querySelector<HTMLInputElement>('input[type=search]')!.value='';stopAdminOnlineActivity();};
  activate=()=>navigate('overview');
  activate();
}
