import { supabase } from '../services/supabase';
import './leaderboard.css';

interface Standing { username:string; gold:number; crop_value:number; house_value:number; pen_value:number; total:number }

export function openLeaderboard(content:HTMLElement,username=''):()=>void {
  content.innerHTML='<div class="farm-ranks"><section class="rank-overview"><div class="rank-overview-icon" aria-hidden="true">🏆</div><div><small>อันดับฟาร์ม</small><h3>5 ฟาร์มมูลค่าสูงสุด</h3><p class="leaderboard-note">เหรียญสด + พืชที่กำลังโต + บ้าน + คอกที่ปลดล็อก</p></div></section><p role="status">กำลังโหลดอันดับ…</p><ol class="farm-rank-list" aria-label="5 อันดับแรก"></ol></div>';
  const status=content.querySelector('[role=status]')!,body=content.querySelector('ol')!;
  if(!supabase){status.textContent='ต้องเชื่อมต่อเกมออนไลน์เพื่อดูอันดับ';return ()=>{};}
  const client=supabase;
  let closed=false,busy=false,queued=false;
  const refresh=async()=>{
    if(closed)return;
    if(busy){queued=true;return;}
    busy=true;
    try{
      const {data,error}=await client.rpc('farm_asset_leaderboard');
      if(closed)return;
      if(error){status.textContent='โหลดอันดับไม่สำเร็จ';return;}
      const rows=(data??[]) as Standing[];
      status.textContent=rows.length?'':'ยังไม่มีข้อมูลอันดับ';
      const money=(value:number)=>Number(value).toLocaleString('th-TH');
      body.replaceChildren(...rows.slice(0,5).map((row,index)=>{
        const card=document.createElement('li');card.dataset.rank=String(index+1);
        const heading=document.createElement('div');heading.className='farm-rank-heading';
        const rank=document.createElement('span');rank.className='farm-rank-medal';
        rank.textContent=String(index+1);rank.setAttribute('aria-label','อันดับ '+(index+1));
        const name=document.createElement('strong');name.textContent=row.username;
        if(username&&row.username===username){const own=document.createElement('span');own.className='rank-own';own.textContent='คุณ';name.append(own);card.classList.add('rank-self');}
        const total=document.createElement('div');total.className='farm-rank-total';
        const totalLabel=document.createElement('small');totalLabel.textContent='มูลค่ารวม';const totalValue=document.createElement('span');totalValue.textContent='🪙 '+money(row.total);total.append(totalLabel,totalValue);
        total.setAttribute('aria-label','มูลค่ารวม '+money(row.total)+' เหรียญ');
        heading.append(rank,name,total);
        const stats=document.createElement('dl');stats.className='farm-rank-stats';
        for(const [label,value] of [['เหรียญสด',row.gold],['พืชคาดการณ์',row.crop_value],['บ้าน',row.house_value],['คอกสัตว์',row.pen_value]] as const){
          const stat=document.createElement('div');
          const term=document.createElement('dt');term.textContent=label;
          const amount=document.createElement('dd');amount.textContent=money(value);
          stat.append(term,amount);stats.append(stat);
        }
        card.append(heading,stats);
        return card;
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
