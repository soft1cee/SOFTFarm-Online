import { CROPS } from '../simulation/farming';
import type { AdminPlayer, FarmRepository } from '../services/farmRepository';
import './dashboard.css';

let initialized=false;
export function setupAdminDashboard(repository:FarmRepository):void {
  if(initialized)return;
  initialized=true;
  const root=document.querySelector<HTMLElement>('#admin-dashboard')!;
  const header=root.querySelector('header')!;
  const cards=[...root.querySelectorAll<HTMLElement>('.admin-card')];
  const sidebar=document.createElement('aside');sidebar.className='admin-sidebar';
  sidebar.innerHTML='<div class="admin-brand"><span>✿</span><div><b>SOFTFarm</b><small>ศูนย์ผู้ดูแล</small></div></div><nav aria-label="หมวดผู้ดูแล"></nav>';
  const workspace=document.createElement('div');workspace.className='admin-workspace';workspace.append(header);
  const pages=new Map<string,HTMLElement>();
  for(const [id,label,icon] of [['overview','ภาพรวม','◈'],['players','ผู้เล่นและไอเทม','♟'],['crops','เศรษฐกิจพืช','🌱'],['tools','อุปกรณ์','⛏'],['animals','ปศุสัตว์','🐓'],['houses','บ้าน','🏠']]){
    const page=document.createElement('section');page.className='admin-page';page.dataset.page=id;page.hidden=true;pages.set(id!,page);workspace.append(page);
    const button=document.createElement('button');button.type='button';button.dataset.page=id;button.textContent=icon+'  '+label;
    sidebar.querySelector('nav')!.append(button);
  }
  root.replaceChildren(sidebar,workspace);
  pages.get('crops')!.append(cards[0]!);
  pages.get('tools')!.append(cards[1]!);
  const thiefHost=document.createElement('div');thiefHost.id='admin-thief-prices';thiefHost.className='admin-crops';
  cards[1]!.querySelector('h2')!.textContent='ราคาอุปกรณ์';
  cards[1]!.append(document.createElement('h3'),thiefHost);cards[1]!.querySelector('h3')!.textContent='ที่ขโมยพืช';
  pages.get('animals')!.append(cards[2]!);
  pages.get('players')!.append(cards[3]!);
  pages.get('houses')!.append(cards[4]!);
  const overview=pages.get('overview')!;
  overview.innerHTML='<div class="admin-page-heading"><div><small>ภาพรวมระบบ</small><h1>สถิติฟาร์ม</h1></div><button type="button" data-refresh>↻ รีเฟรช</button></div><div class="admin-metrics"></div><div class="admin-charts"><article><h2>สมาชิกใหม่ 7 วัน</h2><div class="admin-bars"></div></article><article><h2>ระดับผู้เล่น</h2><div class="admin-donut"></div><p class="admin-legend"></p></article></div><p class="admin-feedback" role="status"></p>';
  const players=pages.get('players')!;
  const manager=document.createElement('article');manager.className='admin-player-manager';
  manager.innerHTML='<div class="admin-page-heading"><div><small>บัญชีผู้เล่น</small><h1>จัดการผู้เล่น</h1></div></div><label class="admin-search">ค้นหา Username<input type="search" placeholder="ค้นหาชื่อผู้เล่น"></label><div class="admin-player-list"></div><div class="admin-pagination"><button type="button" data-prev>ก่อนหน้า</button><button type="button" data-next>ถัดไป</button></div><p class="admin-feedback" role="status"></p><div class="admin-player-editor" hidden></div>';
  players.prepend(manager);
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
    editor.innerHTML='<h2></h2><form data-item><label>ไอเทม<select required></select></label><label>จำนวนที่ต้องการ<input type="number" min="0" max="1000000" step="1" required></label><button>ตั้งจำนวน</button></form><form data-gold><label>เพิ่ม / ลดเหรียญ<input type="number" step="1" required></label><button>ปรับเหรียญ</button></form><button type="button" data-ban></button>';
    editor.querySelector('h2')!.textContent=p.username;
    const select=editor.querySelector('select')!;
    const items=[...CROPS.flatMap(c=>[...Array.from({length:5},(_,i)=>['seed:'+c.id+'-lv'+(i+1),c.name+' เมล็ด Lv.'+(i+1)]),['item:'+c.id,c.name],['item:crop-thief-'+c.id,'ที่ขโมย'+c.name]]),
      ...[['egg','ไข่'],['bacon','เบคอน'],['milk','นมวัว'],['chicken-feed','อาหารไก่'],['pig-feed','อาหารหมู'],['cow-feed','อาหารวัว']].map(([id,label])=>['item:'+id,label!]),
      ...[['stone','จอบหิน'],['iron','จอบเหล็ก'],['diamond','จอบเพชร']].map(([id,label])=>['hoe:'+id,label!])];
    for(const [id,label] of items){const option=document.createElement('option');option.value=id!;option.textContent=label!;select.append(option);}
    const run=async(fn:()=>Promise<unknown>)=>{try{await fn();feedback.textContent='บันทึกแล้ว';editor.hidden=true;await refresh();}catch(error){feedback.textContent=String((error as {message?:string}).message??error);}};
    editor.querySelector<HTMLFormElement>('[data-item]')!.onsubmit=e=>{e.preventDefault();void run(()=>repository.adminItem(p.id,select.value,Number(editor.querySelector<HTMLInputElement>('[data-item] input')!.value)));};
    editor.querySelector<HTMLFormElement>('[data-gold]')!.onsubmit=e=>{e.preventDefault();void run(()=>repository.adjustPlayerGold(p.username,Number(editor.querySelector<HTMLInputElement>('[data-gold] input')!.value)));};
    const banned=!!p.banned_until&&new Date(p.banned_until)>new Date(),ban=editor.querySelector<HTMLButtonElement>('[data-ban]')!;
    ban.textContent=banned?'ยกเลิกระงับบัญชี':'ระงับบัญชี';ban.onclick=()=>{if(window.confirm(banned?'ยกเลิกระงับบัญชีนี้?':'ระงับบัญชีนี้?'))void run(()=>repository.adminAccount(p.id,!banned));};
  }
  const navigate=(id:string)=>{for(const [key,page] of pages)page.hidden=key!==id;
    sidebar.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.classList.toggle('active',b.dataset.page===id));
    if(id==='overview'||id==='players')void refresh();
  };
  sidebar.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.onclick=()=>navigate(b.dataset.page!));
  overview.querySelector<HTMLButtonElement>('[data-refresh]')!.onclick=()=>void refresh();
  manager.querySelector<HTMLInputElement>('input[type=search]')!.oninput=e=>{search=(e.target as HTMLInputElement).value;offset=0;window.clearTimeout(debounce);debounce=window.setTimeout(()=>void refresh(),250);};
  manager.querySelector<HTMLButtonElement>('[data-prev]')!.onclick=()=>{offset=Math.max(0,offset-50);void refresh();};
  manager.querySelector<HTMLButtonElement>('[data-next]')!.onclick=()=>{offset+=50;void refresh();};
  navigate('overview');
}
