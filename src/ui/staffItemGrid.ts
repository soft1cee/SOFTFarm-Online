export interface StaffItemOption { id:string; name:string; art:string; group:string }
export interface StaffItemGrid {
  select:(id:string)=>void;
  update:(counts:Readonly<Record<string,number>>)=>void;
  setBusy:(busy:boolean)=>void;
}
/** Shared picker for the roster's player and a clicked Co-op player.
 * Only catalog art is interpreted as HTML; labels/counts use textContent. */
export function mountStaffItemGrid(host:HTMLElement,options:readonly StaffItemOption[],selected:string,onSelect:(id:string)=>void):StaffItemGrid{
  const box=document.createElement('section');box.className='staff-item-picker';
  const label=document.createElement('label');label.textContent='เลือกไอเทมสำหรับเพิ่ม / ลด';
  const search=document.createElement('input');search.type='search';search.placeholder='ค้นหาชื่อไอเทม…';search.setAttribute('aria-label','ค้นหาไอเทม');
  const groups=document.createElement('nav');groups.className='staff-item-groups';groups.setAttribute('aria-label','หมวดไอเทม');
  const grid=document.createElement('div');grid.className='staff-item-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label','รายการไอเทม');
  const chosen=document.createElement('p');chosen.className='staff-item-choice';chosen.setAttribute('aria-live','polite');
  const empty=document.createElement('p');empty.textContent='ไม่พบไอเทม';empty.hidden=true;
  let counts:Readonly<Record<string,number>>={},category='ทั้งหมด',busy=false;
  const render=()=>{
    const q=search.value.trim().toLocaleLowerCase('th-TH');
    groups.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.category===category));b.disabled=busy;});
    grid.replaceChildren();
    for(const option of options.filter(o=>(category==='ทั้งหมด'||category===o.group)&&(!q||(o.name+' '+o.id).toLocaleLowerCase('th-TH').includes(q)))){
      const card=document.createElement('button');card.type='button';card.className='staff-item-card';card.dataset.staffItem=option.id;card.disabled=busy;card.setAttribute('aria-pressed',String(selected===option.id));
      const art=document.createElement('span');art.className='staff-item-art';art.innerHTML=option.art;art.setAttribute('aria-hidden','true');
      const name=document.createElement('b');name.textContent=option.name;
      const amount=document.createElement('small');amount.textContent='มี '+(counts[option.id]??0).toLocaleString('th-TH');
      card.append(art,name,amount);
      card.onclick=()=>{selected=option.id;onSelect(selected);render();};
      grid.append(card);
    }
    empty.hidden=grid.childElementCount!==0;
    const item=options.find(o=>o.id===selected);
    chosen.textContent=item?'เลือก: '+item.name+' · มี '+(counts[item.id]??0).toLocaleString('th-TH'):'เลือกไอเทมก่อน';
    search.disabled=busy;
  };
  for(const group of ['ทั้งหมด',...new Set(options.map(o=>o.group))]){
    const tab=document.createElement('button');tab.type='button';tab.dataset.category=group;tab.textContent=group;tab.onclick=()=>{category=group;render();};groups.append(tab);
  }
  search.oninput=()=>{category='ทั้งหมด';render();};
  label.append(search);box.append(label,groups,grid,empty,chosen);host.prepend(box);render();
  return {select:id=>{selected=id;render();},update:next=>{counts=next;render();},setBusy:value=>{if(value!==busy){busy=value;render();}}};
}
