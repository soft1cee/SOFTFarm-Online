import './staffSelfGrant.css';
export type GrantGroup='เมล็ดพันธุ์'|'ผลผลิต'|'อาหารสัตว์'|'อุปกรณ์'|'ตกปลา'|'แฟชั่น'|'อื่น ๆ';
export type GrantOption={id:string;name:string;group:GrantGroup;count:number;capacity:number;art:string};
const n=(value:number)=>value.toLocaleString('th-TH');
const GROUPS:readonly GrantGroup[]=['เมล็ดพันธุ์','ผลผลิต','อาหารสัตว์','อุปกรณ์','ตกปลา','แฟชั่น','อื่น ๆ'];
const art=(option:GrantOption)=>{const icon=document.createElement('span');icon.className='grant-item-art';icon.setAttribute('aria-hidden','true');icon.innerHTML=option.art;return icon;};
export function mountStaffSelfGrant(host:HTMLElement,options:GrantOption[],busy:boolean,selected:string,submit:(option:GrantOption,quantity:number)=>void):void{
  const box=document.createElement('section');box.className='staff-self-grant';box.id='staff-self-grant';
  box.innerHTML='<div class="grant-heading"><span aria-hidden="true">👑</span><div><h3>เพิ่มไอเทมให้ตัวเอง</h3><p>สำหรับผู้ดูแลเท่านั้น · เพิ่มเข้าบัญชีของคุณโดยตรง</p></div></div><form><div class="grant-picker"><label for="staff-grant-open">เลือกไอเทม</label><button type="button" id="staff-grant-open" aria-expanded="false" aria-controls="staff-grant-picker-list"></button><input id="staff-grant-item" type="hidden"></div><label>จำนวนที่ต้องการเพิ่ม<input id="staff-grant-quantity" type="number" required min="1" step="1" value="1" inputmode="numeric"></label><p id="staff-grant-summary" aria-live="polite"></p><button type="submit" id="staff-grant-submit">ยืนยันเพิ่มไอเทม</button><section id="staff-grant-picker-list" hidden aria-label="รายการไอเทม"><div class="grant-picker-search"><input type="search" id="staff-grant-search" aria-label="ค้นหาไอเทม" placeholder="ค้นหาชื่อไอเทม…"><button type="button" id="staff-grant-picker-close">ปิด</button></div><nav class="grant-picker-groups" aria-label="หมวดไอเทม"></nav><div class="grant-picker-grid" role="group" aria-label="ไอเทมที่เลือกได้"></div><p class="grant-picker-empty" hidden>ไม่พบไอเทมที่ตรงกับคำค้นหา</p></section></form>';
  const form=box.querySelector('form')!,item=form.querySelector<HTMLInputElement>('#staff-grant-item')!,quantity=form.querySelector<HTMLInputElement>('#staff-grant-quantity')!,summary=form.querySelector<HTMLElement>('#staff-grant-summary')!,button=form.querySelector<HTMLButtonElement>('#staff-grant-submit')!,open=form.querySelector<HTMLButtonElement>('#staff-grant-open')!,picker=form.querySelector<HTMLElement>('#staff-grant-picker-list')!,search=form.querySelector<HTMLInputElement>('#staff-grant-search')!,close=form.querySelector<HTMLButtonElement>('#staff-grant-picker-close')!,groups=form.querySelector<HTMLElement>('.grant-picker-groups')!,grid=form.querySelector<HTMLElement>('.grant-picker-grid')!,empty=form.querySelector<HTMLElement>('.grant-picker-empty')!;
  item.value=options.find(o=>o.id===selected)?.id??options[0]?.id??'';
  const current=()=>options.find(o=>o.id===item.value);
  let category:GrantGroup|'ทั้งหมด'=current()?.group??'ทั้งหมด';
  let pending=busy;
  const refresh=()=>{
    const o=current(),max=o?Math.max(0,o.capacity-o.count):0,value=Number(quantity.value);
    quantity.max=String(max);
    summary.textContent=o?(max===0?'ไอเทมนี้ถึงจำนวนสูงสุดแล้ว':'มี '+n(o.count)+' · เพิ่มได้สูงสุด '+n(max)+(Number.isSafeInteger(value)&&value>0&&value<=max?' · หลังเพิ่ม '+n(o.count+value):'')):'ไม่มีไอเทม';
    button.disabled=pending||!picker.hidden||!o||!Number.isSafeInteger(value)||value<1||value>max;
    open.disabled=quantity.disabled=pending;
    search.disabled=close.disabled=pending;
    open.replaceChildren();
    if(o){const detail=document.createElement('span'),name=document.createElement('b'),stock=document.createElement('small');detail.className='grant-chosen-text';name.textContent=o.name;stock.textContent=o.group+' · มี '+n(o.count);detail.append(name,stock);open.append(art(o),detail);}
    else open.textContent='ไม่มีไอเทมให้เลือก';
    const arrow=document.createElement('span');arrow.className='grant-picker-arrow';arrow.textContent=picker.hidden?'▾':'▴';arrow.setAttribute('aria-hidden','true');open.append(arrow);
  };
  const hide=()=>{picker.hidden=true;open.setAttribute('aria-expanded','false');refresh();};
  const render=()=>{
    const query=search.value.trim().toLocaleLowerCase('th-TH');
    for(const tab of groups.querySelectorAll<HTMLButtonElement>('button'))tab.setAttribute('aria-pressed',String(tab.dataset.group===category));
    const results=options.filter(o=>(category==='ทั้งหมด'||o.group===category)&&(!query||(o.name+' '+o.id+' '+o.group).toLocaleLowerCase('th-TH').includes(query)));
    grid.replaceChildren();empty.hidden=results.length>0;
    for(const o of results){
      const card=document.createElement('button');card.type='button';card.className='grant-picker-card';card.dataset.grantOption=o.id;card.setAttribute('aria-pressed',String(o.id===item.value));card.disabled=pending;
      const info=document.createElement('span'),name=document.createElement('b'),count=document.createElement('small');info.className='grant-picker-info';name.textContent=o.name;count.textContent='มี '+n(o.count);info.append(name,count);card.append(art(o),info);
      card.onclick=()=>{if(pending)return;item.value=o.id;quantity.value='1';hide();open.focus();};
      grid.append(card);
    }
  };
  for(const group of ['ทั้งหมด',...GROUPS] as const){
    const tab=document.createElement('button');tab.type='button';tab.dataset.group=group;tab.textContent=group;tab.setAttribute('aria-pressed','false');tab.disabled=pending;
    tab.onclick=()=>{if(pending)return;category=group;render();};groups.append(tab);
  }
  open.onclick=()=>{if(pending)return;if(!picker.hidden){hide();return;}picker.hidden=false;open.setAttribute('aria-expanded','true');search.value='';category=current()?.group??'ทั้งหมด';render();refresh();};
  close.onclick=()=>{if(!pending){hide();open.focus();}};
  search.oninput=()=>{category='ทั้งหมด';render();};
  quantity.oninput=refresh;
  form.onsubmit=event=>{
    event.preventDefault();const o=current(),value=Number(quantity.value);
    if(button.disabled||pending||!o||!Number.isSafeInteger(value)||value<1||value>o.capacity-o.count)return;
    pending=true;hide();button.textContent='กำลังเพิ่ม…';submit(o,value);
  };
  refresh();if(busy)button.textContent='กำลังเพิ่ม…';
  host.prepend(box);
}
