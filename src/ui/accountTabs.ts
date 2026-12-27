export function setupAccountTabs():void {
  const card=document.querySelector<HTMLElement>('#account-modal .account-card')!;
  if(card.querySelector('.account-tabs'))return;
  const sections=[...card.querySelectorAll<HTMLElement>('.account-layout>section')];
  const groups=[{id:'account',label:'บัญชี',sections:[0,2]},{id:'security',label:'รหัสผ่าน',sections:[1]},{id:'friends',label:'เพื่อน',sections:[3]},{id:'coop',label:'ฟาร์มร่วมกัน',sections:[4]}];
  const nav=document.createElement('nav');nav.className='account-tabs';nav.setAttribute('aria-label','หมวดบัญชี');
  const status=card.querySelector<HTMLElement>('#auth-status')!;status.setAttribute('role','status');
  card.querySelector('header')!.after(nav,status);
  function show(id:string):void {
    card.querySelector<HTMLElement>('.account-layout')!.dataset.activeTab=id;
    for(const group of groups)for(const index of group.sections)sections[index]!.hidden=group.id!==id;
    nav.querySelectorAll<HTMLButtonElement>('button').forEach(button=>{const active=button.dataset.tab===id;button.classList.toggle('active',active);button.setAttribute('aria-current',active?'page':'false');});
    card.dispatchEvent(new CustomEvent('accounttabchange',{bubbles:true,detail:id}));
  }
  for(const group of groups){const button=document.createElement('button');button.type='button';button.textContent=group.label;button.dataset.tab=group.id;button.onclick=()=>{show(group.id);if(group.id==='friends')card.querySelector<HTMLInputElement>('#friend-username')!.focus();};nav.append(button);}
  sections[0]!.querySelector('h3')!.textContent='ข้อมูลบัญชีของฉัน';

  show('account');
}
