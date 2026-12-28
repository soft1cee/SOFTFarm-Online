import { supabase } from '../services/supabase';
import type { FarmSnapshot } from '../services/farmRepository';
import './seedGift.css';
type Seed={id:string;name:string;count:number};
type Gift={id:string;sender:string;recipient:string;room:string;senderName:string;recipientName:string;seed:string;quantity:number;status:'pending'|'accepted'|'rejected'|'cancelled'|'expired';expiresAt:string;state?:FarmSnapshot};
type Context={room:string;me:string};
type Revision={p_revision:number;p_gift_revision:number;p_reset:string|null};
type Options={
 context:()=>Context|null;
 peer:(id:string)=>string|null;
 addFriend:(id:string,name:string)=>Promise<'sent'|'pending'|'accepted'|'incoming'>;
 seeds:()=>Seed[];
 acquire:()=>Promise<Revision>;
 release:()=>void;
 reconcile:(state:FarmSnapshot)=>boolean;
 uncertain:()=>void;
 broadcast:(event:{id:string;from:string;to:string;kind:'offer'|'result'})=>void;
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const thaiSeed=(id:string)=>(({turnip:'หัวผักกาด',potato:'มันฝรั่ง',carrot:'แครอท',tomato:'มะเขือเทศ',pumpkin:'ฟักทอง'} as Record<string,string>)[id.split('-')[0]??'']??'เมล็ด')+' Lv.'+id.slice(-1);
const errors=(error:unknown)=>{
 const m=String((error as {message?:string})?.message??error);
 if(m.includes('does not accept'))return 'ผู้เล่นคนนี้ปิดรับของขวัญ';
 if(m.includes('same active room')||m.includes('Room closed'))return 'ทั้งสองคนต้องอยู่ในฟาร์ม Co-op เดียวกัน';
 if(m.includes('pending'))return 'กำลังมีคำขออื่นอยู่ หรือข้อมูลมีการเปลี่ยนแปลง กรุณาลองอีกครั้ง';
 if(m.includes('cooldown'))return 'โปรดรอก่อนส่งของขวัญอีกครั้ง';
 if(m.includes('Not enough seeds'))return 'เมล็ดไม่พอ';
 return 'ทำรายการไม่สำเร็จ กรุณาลองใหม่';
};
export class SeedGiftUi {
 private popup=document.createElement('aside');
 private toggle=document.createElement('button');
 private preferenceKnown=false;
 private enabled=false;
 private disposed=false;
 private busy=false;
 private friendBusy=false;
 private outgoing:Gift|null=null;
 private incoming:Gift|null=null;
 private timer:number|undefined;
 private offerSeen=new Map<string,number>();
 private lastOfferRead=0;
 constructor(private options:Options){
  this.popup.id='seed-gift-popup';this.popup.hidden=true;this.popup.setAttribute('aria-label','ส่งเมล็ดให้เพื่อน');
  document.body.append(this.popup);
  this.toggle.id='seed-gift-toggle';this.toggle.type='button';this.toggle.setAttribute('role','switch');
  this.toggle.onclick=()=>void this.changePreference();
  document.querySelector('#coop-section')?.append(this.toggle);
  this.paintPreference();void this.loadPreference();
 }
 private async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  if(!supabase)throw Error('Offline');
  const {data,error}=await supabase.rpc(name,args).abortSignal(AbortSignal.timeout(5000));if(error)throw error;
  return data as T;
 }
 private async loadPreference(){try{const value=await this.rpc<boolean>('farm_seed_gift_preference',{p_enabled:null});this.enabled=value===true;this.preferenceKnown=typeof value==='boolean';}catch{/* default off */}if(!this.disposed)this.paintPreference();}
 private paintPreference(){
  this.toggle.setAttribute('aria-checked',String(this.enabled));
  this.toggle.textContent='🎁 รับเมล็ดจากผู้เล่น · '+(this.preferenceKnown?(this.enabled?'เปิด':'ปิด'):'ตรวจสอบไม่ได้');
 }
 private async changePreference(){
  if(this.toggle.disabled)return;this.toggle.disabled=true;
  try{const value=await this.rpc<boolean>('farm_seed_gift_preference',{p_enabled:!this.enabled});this.enabled=value===true;this.preferenceKnown=typeof value==='boolean';
    if(!this.enabled&&this.incoming){this.signal(this.incoming,'result');this.incoming=null;if(!this.outgoing)this.popup.hidden=true;}
  }catch{this.preferenceKnown=false;}finally{this.toggle.disabled=false;this.paintPreference();}
 }
 private clearTimer(){if(this.timer!==undefined)window.clearTimeout(this.timer);this.timer=undefined;}
 private signal(gift:Gift,kind:'offer'|'result'){
  const ctx=this.options.context();if(!ctx||ctx.room!==gift.room)return;
  this.options.broadcast({id:gift.id,from:ctx.me,to:ctx.me===gift.sender?gift.recipient:gift.sender,kind});
 }
 private show(title:string,detail:string){
  this.popup.replaceChildren();this.popup.hidden=false;
  const h=document.createElement('h3');h.textContent=title;
  const p=document.createElement('p');p.textContent=detail;this.popup.append(h,p);
 }
 private button(label:string,action:()=>void){const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=action;this.popup.append(button);return button;}
 private dismiss(message:string){this.show('🎁 ของขวัญเมล็ด',message);this.button('ปิด',()=>{this.popup.hidden=true;});this.clearTimer();}
 open(id:string){
  const ctx=this.options.context(),name=this.options.peer(id);if(!ctx||!name||this.outgoing||this.incoming||this.busy||this.friendBusy)return;
  const available=this.options.seeds().filter(s=>s.count>0);
  this.show('🎁 ให้เมล็ดแก่ '+name,'เลือกเมล็ดและจำนวนที่ต้องการให้');
  const select=document.createElement('select');select.setAttribute('aria-label','ชนิดเมล็ด');
  for(const s of available)select.add(new Option(s.name+' • มี '+s.count,s.id));
  const amount=document.createElement('input');amount.type='number';amount.min='1';amount.max='99';amount.value='1';amount.setAttribute('aria-label','จำนวนเมล็ด');
  const stock=document.createElement('small');stock.setAttribute('role','status');
  const refresh=()=>{const count=available.find(s=>s.id===select.value)?.count??0;amount.max=String(Math.min(99,count));stock.textContent='มีในกระเป๋า '+count+' เมล็ด · ให้ได้สูงสุด '+amount.max;amount.value=String(Math.max(1,Math.min(Number(amount.value)||1,Number(amount.max)||1)));};
  select.onchange=refresh;refresh();
  this.popup.append(select,amount,stock);
  const send=this.button('ยืนยันส่งคำขอ',()=>{const quantity=Number(amount.value);if(Number.isSafeInteger(quantity)&&quantity>0&&quantity<=Math.min(99,Number(amount.max)))void this.offer(id,select.value,quantity);});
  send.disabled=!available.length;
  const friendStatus=document.createElement('small');friendStatus.id='peer-friend-status';friendStatus.setAttribute('role','status');
  const add=this.button('เพิ่มเพื่อน',()=>{
   if(this.friendBusy||add.disabled)return;
   this.friendBusy=true;add.disabled=true;friendStatus.textContent='กำลังตรวจสอบ…';
   void this.options.addFriend(id,name).then(status=>{
    if(this.disposed||!add.isConnected)return;
    const labels={sent:'ส่งคำขอเป็นเพื่อนแล้ว',pending:'ส่งคำขอไว้แล้ว รอตอบรับ',accepted:'เป็นเพื่อนกันแล้ว',incoming:'มีคำขอจากผู้เล่นนี้ ตรวจสอบในเมนูเพื่อน'};
    friendStatus.textContent=labels[status];add.textContent=status==='accepted'?'เป็นเพื่อนแล้ว':status==='incoming'?'มีคำขอรออยู่':'ส่งคำขอแล้ว';
   }).catch(()=>{
    if(!this.disposed&&add.isConnected){friendStatus.textContent='ส่งคำขอไม่สำเร็จ กรุณาลองใหม่';add.disabled=false;}
   }).finally(()=>{this.friendBusy=false;});
  });add.id='peer-add-friend';add.disabled=this.friendBusy;
  this.popup.append(friendStatus);this.button('ยกเลิก',()=>{this.popup.hidden=true;});
 }
 private async offer(recipient:string,seed:string,quantity:number){
  if(this.busy)return;const ctx=this.options.context();if(!ctx||!this.options.peer(recipient))return;
  this.busy=true;let acquired=false;
  const id=crypto.randomUUID();
  this.show('กำลังส่งคำขอ…','กำลังบันทึกข้อมูลฟาร์มเพื่อป้องกันเมล็ดสูญหาย');
  try{
   const revision=await this.options.acquire();acquired=true;
   if(this.disposed||this.options.context()?.room!==ctx.room||!this.options.peer(recipient))throw Error('Room closed');
   const args={p_id:id,p_recipient:recipient,p_room:ctx.room,p_seed:seed,p_quantity:quantity,...revision};
   let gift:Gift;
   try{gift=await this.rpc<Gift>('farm_seed_gift_offer',args);}catch(error){
    if(String((error as {code?:string}).code??'')==='P0001'||String((error as {code?:string}).code??'')==='42501')throw error;
    try{gift=await this.rpc<Gift>('farm_seed_gift_offer',args);}catch(second){this.options.uncertain();throw second;}
   }
   if(this.disposed)return;
   if(gift.status!=='pending'){this.finish(gift);acquired=false;return;}
   this.outgoing=gift;this.show('กำลังรอ '+gift.recipientName+' ตอบรับ',thaiSeed(gift.seed)+' ×'+gift.quantity+' · รอสูงสุด 20 วินาที ระหว่างนี้ยังเดินและแชตได้ แต่พักการใช้ของในกระเป๋าไว้');
   this.button('ยกเลิกคำขอ',()=>void this.cancel());
   this.signal(gift,'offer');this.clearTimer();this.timer=window.setTimeout(()=>void this.cancel(),Math.max(1000,Math.min(20500,new Date(gift.expiresAt).getTime()-Date.now()+300)));
   acquired=false;
  }catch(error){if(acquired)this.options.release();if(!this.disposed)this.dismiss(errors(error));}
  finally{this.busy=false;}
 }
 async receiveEvent(payload:unknown){
  const p=payload as {id?:string;from?:string;to?:string;kind?:string}|null;
  const ctx=this.options.context();if(!ctx||!p?.id||!UUID.test(p.id)||p.to!==ctx.me||!p.from||!this.options.peer(p.from)||this.disposed)return;
  if(p.kind==='result'&&this.outgoing?.id===p.id){await this.checkResult(p.id);return;}
  if(p.kind!=='offer'||!this.enabled||!this.preferenceKnown||this.incoming||this.outgoing||this.busy)return;
  const now=Date.now();if(now-this.lastOfferRead<1000||this.offerSeen.has(p.id))return;
  this.lastOfferRead=now;this.offerSeen.set(p.id,now);for(const [key,stamp] of this.offerSeen)if(now-stamp>60000)this.offerSeen.delete(key);
  try{
   const gift=await this.rpc<Gift>('farm_seed_gift_status',{p_id:p.id});
   if(this.disposed||!this.enabled||this.outgoing||this.incoming||this.busy||gift.status!=='pending'||gift.recipient!==ctx.me||gift.room!==ctx.room||gift.sender!==p.from)return;
   this.incoming=gift;this.show('🎁 '+gift.senderName+' ส่งเมล็ดให้คุณ',thaiSeed(gift.seed)+' ×'+gift.quantity+' · จะได้รับเมื่อกดยอมรับ');
   this.button('รับเมล็ด',()=>void this.answer(true));this.button('ปฏิเสธ',()=>void this.answer(false));
   this.clearTimer();this.timer=window.setTimeout(()=>{if(this.incoming?.id===gift.id&&!this.busy){this.incoming=null;this.dismiss('คำขอหมดเวลา');}},Math.max(1000,Math.min(20500,new Date(gift.expiresAt).getTime()-Date.now()+300)));
  }catch{/* untrusted broadcast may have no matching request */}
 }
 private finish(gift:Gift){
  this.clearTimer();this.outgoing=null;this.incoming=null;
  if(gift.status==='accepted'){
   if(!gift.state||!this.options.reconcile(gift.state)){this.options.uncertain();this.dismiss('ดำเนินการส่งเมล็ดแล้ว กรุณาโหลดเกมใหม่เพื่อดูยอดจริง');}
   else this.dismiss('ส่งหรือรับเมล็ดเรียบร้อยแล้ว');
  }else this.dismiss(gift.status==='cancelled'?'ยกเลิกคำขอแล้ว':gift.status==='expired'?'คำขอหมดเวลา':'คำขอไม่สำเร็จหรือถูกปฏิเสธ');
  this.options.release();
 }
 private async checkResult(id:string){
  if(this.busy)return;this.busy=true;
  try{const gift=await this.rpc<Gift>('farm_seed_gift_status',{p_id:id});if(gift.status!=='pending'&&!this.disposed)this.finish(gift);}
  catch{/* expiry handler will reconcile */}finally{this.busy=false;}
 }
 private async cancel(){
  if(!this.outgoing)return;if(this.busy){this.clearTimer();this.timer=window.setTimeout(()=>void this.cancel(),350);return;}this.busy=true;
  try{const gift=await this.rpc<Gift>('farm_seed_gift_cancel',{p_id:this.outgoing.id});this.signal(gift,'result');if(!this.disposed)this.finish(gift);}
  catch{this.options.uncertain();this.outgoing=null;this.options.release();this.dismiss('ยังยืนยันผลไม่ได้ กรุณาโหลดเกมใหม่');}
  finally{this.busy=false;}
 }
 private async answer(accept:boolean){
  if(this.busy||!this.incoming)return;const request=this.incoming;this.busy=true;let acquired=false;
  try{
   const revision=accept?await this.options.acquire():{p_revision:0,p_gift_revision:0,p_reset:null};
   acquired=accept;const args={p_id:request.id,p_accept:accept,...revision};
   let gift:Gift;try{gift=await this.rpc<Gift>('farm_seed_gift_answer',args);}catch(error){
    if(String((error as {code?:string}).code??'')==='P0001'||String((error as {code?:string}).code??'')==='42501')throw error;
    try{gift=await this.rpc<Gift>('farm_seed_gift_answer',args);}catch(second){if(accept)this.options.uncertain();throw second;}
   }
   if(this.disposed)return;this.signal(gift,'result');this.finish(gift);acquired=false;
  }catch(error){
   if(acquired)this.options.release();
   if(!this.disposed){this.show('ยังรับเมล็ดไม่ได้',errors(error)+' · ปิดเมนูหรือรอให้รายการก่อนหน้าเสร็จแล้วลองอีกครั้ง');this.button('ลองรับอีกครั้ง',()=>void this.answer(true));this.button('ปฏิเสธ',()=>void this.answer(false));}
  }finally{this.busy=false;}
 }
 destroy(){this.disposed=true;this.clearTimer();this.popup.remove();this.toggle.remove();}
}
