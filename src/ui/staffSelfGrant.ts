import './staffSelfGrant.css';
export type GrantOption={id:string;name:string;group:string;count:number;capacity:number};
const n=(value:number)=>value.toLocaleString('th-TH');
export function mountStaffSelfGrant(host:HTMLElement,options:GrantOption[],busy:boolean,selected:string,submit:(option:GrantOption,quantity:number)=>void):void{
  const box=document.createElement('section');box.className='staff-self-grant';box.id='staff-self-grant';
  box.innerHTML='<div class="grant-heading"><span aria-hidden="true">👑</span><div><h3>เพิ่มไอเทมให้ตัวเอง</h3><p>สำหรับผู้ดูแลเท่านั้น · เพิ่มเข้าบัญชีของคุณโดยตรง</p></div></div><form><label>เลือกไอเทม<select id="staff-grant-item" required></select></label><label>จำนวนที่ต้องการเพิ่ม<input id="staff-grant-quantity" type="number" required min="1" step="1" value="1" inputmode="numeric"></label><p id="staff-grant-summary" aria-live="polite"></p><button type="submit" id="staff-grant-submit">ยืนยันเพิ่มไอเทม</button></form>';
  const form=box.querySelector('form')!,item=form.querySelector('select')!,quantity=form.querySelector('input')!,summary=form.querySelector<HTMLElement>('#staff-grant-summary')!,button=form.querySelector('button')!;
  for(const group of [...new Set(options.map(o=>o.group))]){
    const category=document.createElement('optgroup');category.label=group;
    for(const o of options.filter(o=>o.group===group)){const choice=new Option(o.name,o.id);category.append(choice);}
    item.append(category);
  }
  if(options.some(o=>o.id===selected))item.value=selected;
  const current=()=>options.find(o=>o.id===item.value);
  const refresh=()=>{
    const o=current(),max=o?Math.max(0,o.capacity-o.count):0,value=Number(quantity.value);
    quantity.max=String(max);
    summary.textContent=o?(max===0?'ไอเทมนี้ถึงจำนวนสูงสุดแล้ว':'มี '+n(o.count)+' · เพิ่มได้สูงสุด '+n(max)+(Number.isSafeInteger(value)&&value>0&&value<=max?' · หลังเพิ่ม '+n(o.count+value):'')):'ไม่มีไอเทม';
    button.disabled=busy||!o||!Number.isSafeInteger(value)||value<1||value>max;
    item.disabled=quantity.disabled=busy;
  };
  item.onchange=()=>{quantity.value='1';refresh();};quantity.oninput=refresh;
  form.onsubmit=event=>{event.preventDefault();const o=current(),value=Number(quantity.value);if(button.disabled||!o||!Number.isSafeInteger(value)||value<1||value>o.capacity-o.count)return;button.disabled=item.disabled=quantity.disabled=true;button.textContent='กำลังเพิ่ม…';submit(o,value);};
  refresh();if(busy)button.textContent='กำลังเพิ่ม…';
  host.prepend(box);
}
