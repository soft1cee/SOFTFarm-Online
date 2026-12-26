import { CROPS } from '../simulation/farming';
import type { AdminPlayer, FarmRepository } from '../services/farmRepository';
import './dashboard.css';
import { startAdminOnlineActivity,stopAdminOnlineActivity } from './onlineActivity';

let initialized=false;
export function setupAdminDashboard(repository:FarmRepository):void {
  if(initialized){const page=document.querySelector<HTMLElement>('#admin-dashboard .admin-page[data-page="online"]:not([hidden])');if(page)startAdminOnlineActivity(page);return;}
  initialized=true;
  const root=document.querySelector<HTMLElement>('#admin-dashboard')!;
  const header=root.querySelector('header')!;
  const cards=[...root.querySelectorAll<HTMLElement>('.admin-card')];
  const sidebar=document.createElement('aside');sidebar.className='admin-sidebar';
  sidebar.innerHTML='<div class="admin-brand"><span>✿</span><div><b>SOFTFarm</b><small>ศูนย์ผู้ดูแล</small></div></div><nav aria-label="หมวดผู้ดูแล"></nav>';
  const workspace=document.createElement('div');workspace.className='admin-workspace';workspace.append(header);
  const notice=document.createElement('p');notice.className='admin-notice';notice.setAttribute('role','status');notice.hidden=true;workspace.append(notice);
  let noticeTimer:number|undefined;
  const announce=(message:string)=>{notice.textContent=message;notice.hidden=false;window.clearTimeout(noticeTimer);noticeTimer=window.setTimeout(()=>{notice.hidden=true;},6000);};
  // Existing settings forms report through these shared status elements.
  for(const id of ['admin-status','upgrade-status','admin-player-balance']){
    const status=root.querySelector<HTMLElement>('#'+id);
    if(status)new MutationObserver(()=>{if(status.textContent)announce(status.textContent);}).observe(status,{childList:true,characterData:true,subtree:true});
  }
  const pages=new Map<string,HTMLElement>();
  for(const [id,label,icon] of [['overview','ภาพรวม','◈'],['online','ออนไลน์ / Log','●'],['players','ผู้เล่นและไอเทม','♟'],['crops','เศรษฐกิจพืช','🌱'],['tools','อุปกรณ์','⛏'],['animals','ปศุสัตว์','🐓'],['houses','บ้าน','🏠']]){
    const page=document.createElement('section');page.className='admin-page';page.dataset.page=id;page.hidden=true;pages.set(id!,page);workspace.append(page);
    const button=document.createElement('button');button.type='button';button.dataset.page=id;button.textContent=icon+'  '+label;
    sidebar.querySelector('nav')!.append(button);
  }
  root.replaceChildren(sidebar,workspace);
  pages.get('crops')!.append(cards[0]!);
  pages.get('tools')!.append(cards[1]!);
  const thiefHost=document.createElement('div');thiefHost.id='admin-thief-prices';thiefHost.className='admin-crops admin-price-grid';
  cards[1]!.querySelector('h2')!.textContent='ราคาอุปกรณ์';
  cards[1]!.querySelector('#admin-tools')!.classList.add('admin-price-grid');
  pages.get('animals')!.append(cards[2]!);
  pages.get('players')!.append(cards[3]!);
  const houseCard=cards[4]!;
  houseCard.querySelector('h2')!.textContent='บ้านและตัวละคร';
  const columns=document.createElement('div');columns.className='admin-house-columns';
  const pricing=document.createElement('section');
  const wardrobe=document.createElement('section');wardrobe.id='admin-wardrobe';
  pricing.innerHTML='<h3>ราคาบ้าน</h3>';
  pricing.append(houseCard.querySelector('#admin-upgrades')!);
  const thiefTitle=document.createElement('h3');thiefTitle.textContent='ราคาที่ขโมยพืช';
  pricing.append(thiefTitle,thiefHost);columns.append(pricing,wardrobe);
  houseCard.insertBefore(columns,houseCard.querySelector('#upgrade-status'));
  pages.get('houses')!.append(houseCard);
  const overview=pages.get('overview')!;
  overview.innerHTML='<div class="admin-page-heading"><div><small>ภาพรวมระบบ</small><h1>สถิติฟาร์ม</h1></div><button type="button" data-refresh>↻ รีเฟรช</button></div><div class="admin-metrics"></div><div class="admin-charts"><article><h2>สมาชิกใหม่ 7 วัน</h2><div class="admin-bars"></div></article><article><h2>ระดับผู้เล่น</h2><div class="admin-donut"></div><p class="admin-legend"></p></article></div><p class="admin-feedback" role="status"></p>';
  const players=pages.get('players')!;
  const manager=document.createElement('article');manager.className='admin-player-manager';
  manager.innerHTML='<div class="admin-page-heading"><div><small>บัญชีผู้เล่น</small><h1>จัดการผู้เล่น</h1></div></div><label class="admin-search">ค้นหาชื่อผู้เล่น<input type="search" placeholder="พิมพ์ Username เพื่อค้นหา"></label><div class="admin-player-columns" aria-hidden="true"><span>ผู้เล่น</span><span>ระดับ</span><span>เหรียญ</span><span>สถานะ</span><span>จัดการ</span></div><div class="admin-player-list"></div><div class="admin-pagination"><button type="button" data-prev>ก่อนหน้า</button><button type="button" data-next>ถัดไป</button></div><p class="admin-feedback" role="status"></p><div class="admin-player-editor" hidden></div>';
  players.prepend(manager);
  manager.querySelector('.admin-search')!.after(manager.querySelector('.admin-player-editor')!);
  cards[3]!.querySelector('h2')!.textContent='ปรับเหรียญด้วย Username';
  const quickMoney=document.createElement('details');quickMoney.className='admin-quick-money';
  const quickLabel=document.createElement('summary');quickLabel.textContent='ปรับเหรียญด้วย Username โดยตรง';
  cards[3]!.before(quickMoney);quickMoney.append(quickLabel,cards[3]!);
  let offset=0,search='',request=0,debounce:number|undefined;
  const feedback=manager.querySelector<HTMLElement>('.admin-feedback')!;
  async function refresh():Promise<void>{
    const serial=++request;
    try{
      const data=await repository.adminOverview(search,offset);if(serial!==request)return;
      overview.querySelector('.admin-metrics')!.innerHTML=[['ผู้เล่นทั้งหมด',data.total],['ผู้เล่นระดับ 2 ขึ้นไป',data.levelled],['เหรียญรวม',data.gold]].map(([label,n])=>`<article><small>${label}</small><strong>${Number(n).toLocaleString('th-TH')}</strong></article>`).join('');
      const max=Math.max(1,...data.days.map(d=>d.count));
      overview.querySelector('.admin-bars')!.innerHTML=data.days.map(d=>`<div><b>${d.count}</b><i style="height:${Math.max(3,d.count/max*100)}px"></i><small>${d.day.slice(5)}</small></div>`).join('');
      const ratio=data.total?Math.round(data.levelled/data.total*100):0;
      overview.querySelector<HTMLElement>('.admin-donut')!.style.setProperty('--ratio',ratio+'%');
      overview.querySelector('.admin-legend')!.textContent=`Lv.2+ ${data.levelled} คน · อื่น ๆ ${data.total-data.levelled} คน`;
      const list=manager.querySelector('.admin-player-list')!;list.replaceChildren();
      for(const player of data.players){
        const row=document.createElement('div');row.className='admin-player-row';
        const name=document.createElement('b');name.textContent=player.username;
        const level=document.createElement('span');level.textContent='Lv. '+(player.snapshot.level??1);
        const gold=document.createElement('span');gold.textContent='🪙 '+(player.snapshot.gold??0).toLocaleString();
        const status=document.createElement('span');status.textContent=player.banned_until&&new Date(player.banned_until)>new Date()?'ระงับ':'ใช้งานได้';
        const edit=document.createElement('button');edit.type='button';edit.textContent='จัดการ';edit.onclick=()=>editPlayer(player);
        row.append(name,level,gold,status,edit);list.append(row);
      }
      if(!data.players.length)list.textContent='ไม่พบผู้เล่น';
      manager.querySelector<HTMLButtonElement>('[data-prev]')!.disabled=offset===0;
      manager.querySelector<HTMLButtonElement>('[data-next]')!.disabled=data.players.length<50;
    }catch(error){if(serial===request){feedback.textContent=String((error as {message?:string}).message??error);overview.querySelector('.admin-feedback')!.textContent=feedback.textContent;}}
  }
  function editPlayer(p:AdminPlayer):void{
    const editor=manager.querySelector<HTMLElement>('.admin-player-editor')!;editor.hidden=false;
    editor.innerHTML='<div class="admin-editor-heading"><h2 tabindex="-1"></h2><button type="button" data-close>ปิด</button></div><form data-item><label>ไอเทม<select required></select></label><label>จำนวน<input type="number" min="1" max="1000000" step="1" required></label><button type="submit" value="add">เพิ่มไอเทม</button><button type="submit" value="remove">นำไอเทมออก</button></form><button type="button" data-staff></button><form data-gold><label>เพิ่ม / ลดเหรียญ<input type="number" step="1" required></label><button>ปรับเหรียญ</button></form><button type="button" data-ban></button><button type="button" data-reset>รีเซ็ตฟาร์ม</button><button type="button" data-delete>ลบบัญชีผู้เล่น</button>';
    editor.querySelector('h2')!.textContent=p.username;
    editor.querySelector<HTMLButtonElement>('[data-close]')!.onclick=()=>{editor.hidden=true;};
    editor.querySelector<HTMLElement>('h2')!.focus();editor.scrollIntoView({block:'nearest',behavior:'smooth'});
    const select=editor.querySelector('select')!;
    const items=[...CROPS.flatMap(c=>[...Array.from({length:5},(_,i)=>['seed:'+c.id+'-lv'+(i+1),c.name+' เมล็ด Lv.'+(i+1)]),['item:'+c.id,c.name],['item:crop-thief-'+c.id,'ที่ขโมย'+c.name]]),
      ...[['fish-carp','ปลาตะเพียน'],['fish-snakehead','ปลาช่อน'],['fish-tilapia','ปลาทับทิม'],['wooden-rod','เบ็ดตกปลาไม้'],['fishing-bait','เหยื่อตกปลา'],['shop-coupon','บัตรส่วนลด 10%'],['wing01','Wing01'],['wing02','Wing02'],['santa-hat','Santa hat'],['egg','ไข่'],['bacon','เบคอน'],['milk','นมวัว'],['chicken-feed','อาหารไก่'],['pig-feed','อาหารหมู'],['cow-feed','อาหารวัว']].map(([id,label])=>['item:'+id,label!]),
      ...[['stone','จอบหิน'],['iron','จอบเหล็ก'],['diamond','จอบเพชร']].map(([id,label])=>['hoe:'+id,label!])];
    for(const [id,label] of items){const option=document.createElement('option');option.value=id!;option.textContent=label!;select.append(option);}
    const run=async(fn:()=>Promise<unknown>)=>{const buttons=[...editor.querySelectorAll<HTMLButtonElement>('button')];buttons.forEach(b=>b.disabled=true);try{await fn();feedback.textContent='บันทึกแล้ว';announce('บันทึกข้อมูลผู้เล่นแล้ว');editor.hidden=true;await refresh();}catch(error){feedback.textContent=String((error as {message?:string}).message??error);announce(feedback.textContent);}finally{buttons.forEach(b=>b.disabled=false);}};
    const roleButton=editor.querySelector<HTMLButtonElement>('[data-staff]')!;
    roleButton.textContent=p.staff?'ถอด Role Admin User':'ตั้งเป็น Admin User';
    roleButton.onclick=()=>void run(()=>repository.setStaff(p.id,!p.staff));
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
            dialog.close();editor.hidden=true;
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
  const navigate=(id:string)=>{for(const [key,page] of pages)page.hidden=key!==id;
    sidebar.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.classList.toggle('active',b.dataset.page===id));
    if(id==='online')startAdminOnlineActivity(pages.get('online')!);else stopAdminOnlineActivity();
    if(id==='overview'||id==='players')void refresh();
  };
  sidebar.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.onclick=()=>navigate(b.dataset.page!));
  overview.querySelector<HTMLButtonElement>('[data-refresh]')!.onclick=()=>void refresh();
  manager.querySelector<HTMLInputElement>('input[type=search]')!.oninput=e=>{search=(e.target as HTMLInputElement).value;offset=0;window.clearTimeout(debounce);debounce=window.setTimeout(()=>void refresh(),250);};
  manager.querySelector<HTMLButtonElement>('[data-prev]')!.onclick=()=>{offset=Math.max(0,offset-50);void refresh();};
  manager.querySelector<HTMLButtonElement>('[data-next]')!.onclick=()=>{offset+=50;void refresh();};
  window.setInterval(()=>{if(!root.hidden && (!pages.get('overview')!.hidden || (!pages.get('players')!.hidden && manager.querySelector<HTMLElement>('.admin-player-editor')!.hidden)))void refresh();},5000);
  navigate('overview');
}
