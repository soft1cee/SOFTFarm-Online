import { supabase } from '../services/supabase';
import './playerFeedback.css';

let cleanup: (()=>void)|undefined;
export function unmountPlayerFeedback():void {cleanup?.();cleanup=undefined;}
export function mountPlayerFeedback():void {
  unmountPlayerFeedback();
  const card=document.querySelector<HTMLElement>('#account-modal .account-card');
  if(!card||!supabase)return;
  const client=supabase;
  const entry=document.createElement('button');entry.type='button';entry.id='player-feedback-open';entry.textContent='✉ แจ้งบั๊ก / เสนอไอเดีย';
  const dialog=document.createElement('dialog');dialog.id='player-feedback-dialog';dialog.setAttribute('aria-labelledby','player-feedback-title');
  dialog.innerHTML=`<form id="player-feedback-form"><header><h2 id="player-feedback-title">ส่งความคิดเห็นถึงผู้ดูแล</h2><button type="button" data-close aria-label="ปิด">✕</button></header>
  <p>เจอปัญหาหรือมีไอเดียใหม่ ๆ อย่างไร บอกทีมงานได้เลย</p>
  <label>ประเภท<select name="category"><option value="bug">แจ้งบั๊ก / ปัญหา</option><option value="idea">เสนอไอเดีย</option></select></label>
  <label>หัวข้อ<input name="title" placeholder="สรุปเรื่องสั้น ๆ" minlength="3" maxlength="100" required></label>
  <label>รายละเอียด<textarea name="details" placeholder="เล่าให้ทีมงานเข้าใจ เช่น เกิดอะไรขึ้น หรืออยากเห็นอะไรเพิ่ม" minlength="5" maxlength="1000" rows="5" required></textarea></label>
  <small>ไม่ต้องใส่รหัสผ่านหรือข้อมูลส่วนตัว</small><p data-result role="status" aria-live="polite"></p><button class="feedback-send" type="submit">ส่งเรื่องถึงผู้ดูแล</button></form>`;
  const form=dialog.querySelector('form')!,close=dialog.querySelector<HTMLButtonElement>('[data-close]')!,send=dialog.querySelector<HTMLButtonElement>('button[type=submit]')!,result=dialog.querySelector<HTMLElement>('[data-result]')!;
  const category=form.elements.namedItem('category') as HTMLSelectElement,title=form.elements.namedItem('title') as HTMLInputElement,details=form.elements.namedItem('details') as HTMLTextAreaElement;
  let pending=false,disposed=false;
  entry.onclick=()=>{if(!dialog.open){dialog.showModal();if(!pending)category.focus();}};
  close.onclick=()=>{if(!pending)dialog.close();};
  dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
  form.onsubmit=async e=>{
    e.preventDefault();if(pending)return;
    const data={category:category.value,title:title.value.trim(),details:details.value.trim()};
    if(data.title.length<3||data.details.length<5){result.textContent='กรุณากรอกหัวข้อและรายละเอียดให้ครบ';result.dataset.kind='error';return;}
    pending=true;send.disabled=true;close.disabled=true;category.disabled=true;title.disabled=true;details.disabled=true;result.textContent='กำลังส่งเรื่อง…';result.dataset.kind='info';
    try{
      const {error}=await client.from('player_feedback').insert(data);
      if(disposed)return;
      if(error){result.textContent=error.message.includes('Feedback rate limit')?'ส่งเรื่องบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่':'ส่งเรื่องไม่สำเร็จ กรุณาลองอีกครั้ง';result.dataset.kind='error';return;}
      form.reset();result.textContent='ส่งเรื่องถึงผู้ดูแลเรียบร้อยแล้ว ขอบคุณมาก!';result.dataset.kind='success';
    }catch{if(!disposed){result.textContent='เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง';result.dataset.kind='error';}}
    finally{pending=false;send.disabled=false;close.disabled=false;category.disabled=false;title.disabled=false;details.disabled=false;}
  };
  card.querySelector('header')?.after(entry);document.body.append(dialog);
  cleanup=()=>{disposed=true;dialog.remove();entry.remove();};
}
