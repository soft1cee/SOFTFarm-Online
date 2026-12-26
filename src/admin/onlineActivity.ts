import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../services/supabase';

interface OnlinePlayer {id:string;username:string;online_since:string;is_admin:boolean}
interface OnlineEvent {id:number;player_id:string;username:string;event_type:'online'|'offline';reason:'connected'|'logout'|'timeout';occurred_at:string}
interface Snapshot {online:OnlinePlayer[];events:OnlineEvent[]}
const empty=():Snapshot=>({online:[],events:[]});
const dateTime=(value:string)=>new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));

let active:{host:HTMLElement;channel:RealtimeChannel|null;stop:()=>void}|undefined;

export function stopAdminOnlineActivity():void{
  const previous=active;active=undefined;
  previous?.stop();
}

function line(tag:string,text:string,className?:string):HTMLElement{
  const output=document.createElement(tag);output.textContent=text;if(className)output.className=className;
  return output;
}

export function startAdminOnlineActivity(host:HTMLElement,client:SupabaseClient|null=supabase):void{
  if(active?.host===host)return;
  stopAdminOnlineActivity();
  host.innerHTML=`
    <div class="admin-page-heading"><div><small>Realtime · เฉพาะผู้ดูแล</small><h1>ผู้ใช้ออนไลน์ &amp; Log</h1></div><button type="button" data-online-refresh>↻ รีเฟรช</button></div>
    <p data-online-status class="admin-online-status" role="status">กำลังเชื่อมต่อ Realtime…</p>
    <div class="admin-online-layout">
      <article class="admin-card"><span class="admin-kicker">สถานะปัจจุบัน</span><div class="admin-online-title"><h2>🟢 ผู้ใช้ออนไลน์</h2><strong data-online-count>—</strong></div><p>นับหนึ่งคนต่อหนึ่งบัญชี แม้เปิดหลายแท็บ</p>
        <label class="admin-search">ค้นหาชื่อผู้ใช้ออนไลน์<input type="search" data-online-search placeholder="Username"></label>
        <div class="admin-online-list" data-online-list></div>
      </article>
      <article class="admin-card"><span class="admin-kicker">100 รายการล่าสุด</span><h2>🕒 ประวัติการเข้า–ออก</h2>
        <div class="admin-online-filters"><label>ค้นหาชื่อผู้ใช้<input type="search" data-log-search placeholder="Username"></label><label>สถานะ<select data-log-type><option value="">ทั้งหมด</option><option value="online">ออนไลน์</option><option value="offline">ออฟไลน์</option></select></label></div>
        <div class="admin-online-list" data-log-list></div>
      </article>
    </div>
    <p class="admin-online-note">ออกจากระบบจะแจ้งทันทีเมื่อเป็นแท็บสุดท้าย หากปิดเว็บหรือขาดการเชื่อมต่อ ระบบตรวจหมดเวลาในประมาณ 90–120 วินาที</p>`;
  const status=host.querySelector<HTMLElement>('[data-online-status]')!;
  const count=host.querySelector<HTMLElement>('[data-online-count]')!;
  const playerList=host.querySelector<HTMLElement>('[data-online-list]')!;
  const logList=host.querySelector<HTMLElement>('[data-log-list]')!;
  const playerSearch=host.querySelector<HTMLInputElement>('[data-online-search]')!;
  const logSearch=host.querySelector<HTMLInputElement>('[data-log-search]')!;
  const logType=host.querySelector<HTMLSelectElement>('[data-log-type]')!;
  const refreshButton=host.querySelector<HTMLButtonElement>('[data-online-refresh]')!;
  let state=empty(),loaded=false,connected=false,stopped=false,busy=false,dirty=false,timer:number|undefined;
  const render=()=>{
    count.textContent=loaded?state.online.length.toLocaleString('th-TH'):'—';
    playerList.replaceChildren();
    const online=state.online.filter(p=>p.username.toLowerCase().includes(playerSearch.value.trim().toLowerCase()));
    for(const user of online){
      const row=line('div','', 'admin-online-row');
      const title=line('strong',user.username);
      row.append(line('span','', 'admin-online-dot'),title,line('span',user.is_admin?'Admin':'ผู้เล่น','admin-online-role'),line('small','ตั้งแต่ '+dateTime(user.online_since)));
      playerList.append(row);
    }
    if(!online.length)playerList.append(line('p',!loaded?'กำลังโหลดข้อมูล…':state.online.length?'ไม่พบชื่อที่ค้นหา':'ยังไม่มีผู้ใช้ออนไลน์','admin-online-empty'));
    logList.replaceChildren();
    const events=state.events.filter(e=>e.username.toLowerCase().includes(logSearch.value.trim().toLowerCase())&&(!logType.value||e.event_type===logType.value));
    for(const event of events){
      const row=line('div','', 'admin-online-log');
      const label=event.event_type==='online'?'เข้าออนไลน์':event.reason==='logout'?'ออกจากระบบ':'ออฟไลน์ · หมดเวลา';
      row.append(line('span',label,'admin-online-pill '+event.event_type),line('strong',event.username),line('small',dateTime(event.occurred_at)));
      logList.append(row);
    }
    if(!events.length)logList.append(line('p',!loaded?'กำลังโหลดข้อมูล…':state.events.length?'ไม่พบ Log ที่ค้นหา':'ยังไม่มีประวัติ','admin-online-empty'));
  };
  const refresh=async()=>{
    if(stopped||!client)return;
    if(busy){dirty=true;return;}
    busy=true;
    try{
      const {data,error}=await client.rpc('farm_online_snapshot');
      if(stopped)return;
      if(error)throw error;
      state=data as Snapshot;loaded=true;render();
      status.textContent=connected?'● เชื่อมต่อ Realtime แล้ว · อัปเดตเมื่อมีการเปลี่ยนแปลง':'ยังไม่ได้เชื่อมต่อ Realtime · แสดงข้อมูลล่าสุด';
      status.classList.toggle('is-live',connected);
    }catch(e){
      if(stopped)return;
      status.textContent='โหลดข้อมูลไม่สำเร็จ · '+String((e as {message?:string}).message??e);
      status.classList.remove('is-live');
    }finally{
      busy=false;
      if(!stopped&&dirty){dirty=false;requestRefresh();}
    }
  };
  const requestRefresh=()=>{
    if(stopped)return;
    if(busy){dirty=true;return;}
    window.clearTimeout(timer);timer=window.setTimeout(()=>void refresh(),70);
  };
  playerSearch.oninput=logSearch.oninput=render;logType.onchange=render;
  refreshButton.onclick=()=>void refresh();
  const resume=()=>{if(!document.hidden)requestRefresh();};
  document.addEventListener('visibilitychange',resume);
  const channel=client?.channel('admin-online-activity')
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'farm_online_events'},requestRefresh)
    .subscribe(result=>{
      if(stopped)return;
      connected=result==='SUBSCRIBED';
      status.classList.toggle('is-live',connected&&loaded);
      if(connected)requestRefresh();
      else status.textContent='Realtime ขาดการเชื่อมต่อ · ข้อมูลอาจไม่ล่าสุด';
    })??null;
  active={host,channel,stop:()=>{
    stopped=true;window.clearTimeout(timer);document.removeEventListener('visibilitychange',resume);
    if(channel)void client?.removeChannel(channel);
    state=empty();loaded=false;host.replaceChildren();
  }};
  // Initial snapshot, then a second snapshot at subscribe acknowledgement to close the join race.
  render();void refresh();
}
