import { supabase } from '../services/supabase';

interface Standing { username:string; gold:number; crop_value:number; total:number }

export function openLeaderboard(content:HTMLElement):()=>void {
  content.innerHTML='<p class="leaderboard-note">อันดับตามเหรียญสดและมูลค่าเก็บเกี่ยวคาดการณ์ของพืชที่ยังโตไม่เต็มที่</p><p role="status">กำลังโหลดอันดับ…</p><div class="leaderboard-scroll"><table class="leaderboard-table"><thead><tr><th>อันดับ</th><th>ผู้เล่น</th><th>เหรียญสด</th><th>พืชคาดการณ์</th><th>รวม</th></tr></thead><tbody></tbody></table></div>';
  const status=content.querySelector('[role=status]')!,body=content.querySelector('tbody')!;
  if(!supabase){status.textContent='ต้องเชื่อมต่อเกมออนไลน์เพื่อดูอันดับ';return ()=>{};}
  const client=supabase;
  let closed=false,busy=false,queued=false;
  const refresh=async()=>{
    if(closed)return;
    if(busy){queued=true;return;}
    busy=true;
    try{
      const {data,error}=await client.rpc('farm_leaderboard');
      if(closed)return;
      if(error){status.textContent='โหลดอันดับไม่สำเร็จ';return;}
      const rows=(data??[]) as Standing[];
      status.textContent=rows.length?'':'ยังไม่มีข้อมูลอันดับ';
      body.replaceChildren(...rows.map((row,index)=>{
        const tr=document.createElement('tr');
        for(const value of [(['🥇','🥈','🥉'][index]??index+1),row.username,row.gold,row.crop_value,row.total]){
          const cell=document.createElement('td');cell.textContent=typeof value==='number'?value.toLocaleString('th-TH'):String(value);
          tr.append(cell);
        }
        return tr;
      }));
    }finally{
      busy=false;
      if(queued){queued=false;void refresh();}
    }
  };
  let debounce:number|undefined;
  const channel=client.channel('farm-leaderboard')
    .on('broadcast',{event:'changed'},()=>{
      if(debounce!==undefined)return;
      debounce=window.setTimeout(()=>{debounce=undefined;void refresh();},350);
    }).subscribe(state=>{if(state==='SUBSCRIBED')void refresh();});
  // Maturity changes with time even when no farm is saved.
  const timer=window.setInterval(()=>void refresh(),5000);
  void refresh();
  return ()=>{
    closed=true;
    window.clearInterval(timer);
    if(debounce!==undefined)window.clearTimeout(debounce);
    void client.removeChannel(channel);
  };
}
