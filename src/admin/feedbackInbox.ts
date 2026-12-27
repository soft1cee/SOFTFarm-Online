import { supabase } from '../services/supabase';
import './feedbackInbox.css';

const labels={new:'ยังไม่อ่าน',in_progress:'กำลังดำเนินการ',done:'เสร็จแล้ว'} as const;
type Status=keyof typeof labels;
type Entry={id:string;category:'bug'|'idea';title:string;details:string;status:Status;created_at:string;profiles:{username:string}|null};
const PAGE_SIZE=25;
export function createFeedbackInbox(page:HTMLElement){
  page.innerHTML=`<div class="admin-page-heading"><div><h1>ความคิดเห็นจากผู้เล่น</h1><p>แจ้งบั๊กและไอเดียที่ส่งมาจากฟาร์ม</p></div><button type="button" data-feedback-refresh>รีเฟรช</button></div><label class="feedback-filter">กรองสถานะ<select><option value="">ทุกสถานะ</option><option value="new">ยังไม่อ่าน</option><option value="in_progress">กำลังดำเนินการ</option><option value="done">เสร็จแล้ว</option></select></label><p role="status" data-feedback-result class="admin-feedback"></p><div class="feedback-inbox-list"></div><div class="admin-pagination"><button type="button" data-prev>ก่อนหน้า</button><span data-counter></span><button type="button" data-next>ถัดไป</button></div>`;
  const list=page.querySelector<HTMLElement>('.feedback-inbox-list')!,result=page.querySelector<HTMLElement>('[data-feedback-result]')!,filter=page.querySelector('select')!,prev=page.querySelector<HTMLButtonElement>('[data-prev]')!,next=page.querySelector<HTMLButtonElement>('[data-next]')!,counter=page.querySelector<HTMLElement>('[data-counter]')!;
  let generation=0,offset=0;
  const refresh=async()=>{
    const token=++generation;list.replaceChildren();result.textContent='กำลังโหลด…';prev.disabled=next.disabled=true;counter.textContent='';
    if(!supabase){result.textContent='ไม่สามารถเชื่อมต่อได้';return;}
    const client=supabase;
    try{
      let query=client.from('player_feedback').select('id,category,title,details,status,created_at,profiles(username)').order('created_at',{ascending:false}).order('id',{ascending:false});
      if(filter.value)query=query.eq('status',filter.value);
      const {data,error}=await query.range(offset,offset+PAGE_SIZE);
      if(token!==generation)return;
      if(error){result.textContent='โหลดความคิดเห็นไม่สำเร็จ กรุณาลองอีกครั้ง';return;}
      const rows=(data??[]) as unknown as Entry[];
      result.textContent=rows.length?'':'ยังไม่มีความคิดเห็นในสถานะนี้';
      counter.textContent='หน้า '+(Math.floor(offset/PAGE_SIZE)+1);prev.disabled=offset===0;next.disabled=rows.length<=PAGE_SIZE;
      for(const item of rows.slice(0,PAGE_SIZE)){
        const card=document.createElement('article');card.className='feedback-inbox-card';
        card.innerHTML='<header><span data-category></span><small data-meta></small></header><h2></h2><p data-details></p><footer><label>สถานะ <select></select></label><span data-status role="status"></span></footer>';
        card.querySelector('[data-category]')!.textContent=item.category==='bug'?'แจ้งบั๊ก':'เสนอไอเดีย';
        card.querySelector('[data-meta]')!.textContent=(item.profiles?.username??'ไม่ทราบชื่อ')+' · '+new Date(item.created_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'});
        card.querySelector('h2')!.textContent=item.title;card.querySelector('[data-details]')!.textContent=item.details;
        const status=card.querySelector('select')!,message=card.querySelector('[data-status]')!;
        for(const [key,label] of Object.entries(labels)){const option=document.createElement('option');option.value=key;option.textContent=label;status.append(option);}
        let saved=item.status;status.value=saved;
        status.onchange=async()=>{
          status.disabled=true;message.textContent='กำลังบันทึก…';const requested=status.value as Status;
          try{
            const {error,data}=await client.from('player_feedback').update({status:requested}).eq('id',item.id).select('id,status').single();
            if(token!==generation)return;
            if(error||data?.status!==requested)throw Error('update failed');
            saved=requested;message.textContent='บันทึกแล้ว';
            if(filter.value&&filter.value!==saved)void refresh();
          }catch{if(token===generation){message.textContent='บันทึกไม่สำเร็จ';status.value=saved;}}
          finally{status.disabled=false;}
        };
        list.append(card);
      }
    }catch{if(token===generation)result.textContent='เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง';}
  };
  page.querySelector<HTMLButtonElement>('[data-feedback-refresh]')!.onclick=()=>{offset=0;void refresh();};
  filter.onchange=()=>{offset=0;void refresh();};
  prev.onclick=()=>{offset=Math.max(0,offset-PAGE_SIZE);void refresh();};
  next.onclick=()=>{offset+=PAGE_SIZE;void refresh();};
  return {refresh,deactivate(){generation++;offset=0;list.replaceChildren();result.textContent='';filter.value='';counter.textContent='';}};
}
