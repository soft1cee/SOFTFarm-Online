/** Responsive disclosure for existing game action buttons. No game-state or
 * server access: preference is stored only on this browser/device. */
const mobileQuery='(max-width:760px), (pointer:coarse) and (max-width:1024px)';
const preferenceKey='softfarm.mobileDpad.v1';

export function mountMobileFarmUi():void {
  const nav=document.querySelector<HTMLElement>('#farm-actions')!;
  const toggle=document.querySelector<HTMLButtonElement>('#farm-menu-toggle')!;
  const dpad=document.querySelector<HTMLButtonElement>('#mobile-dpad-toggle')!;
  const media=window.matchMedia(mobileQuery);
  const body=document.body;
  let expanded=false;
  let padEnabled=false;
  try{padEnabled=localStorage.getItem(preferenceKey)==='on';}catch{/* Browser blocks storage: session-only toggle remains available. */}
  const visible=(id:string)=>{const el=document.getElementById(id);return !!el&&!el.hidden;};
  const canShow=()=>media.matches&&body.classList.contains('game-ready')&&!body.classList.contains('staff-visiting')&&!visible('shop-panel')&&!visible('account-modal')&&!visible('farm-load-status');
  const paint=()=>{
    const mobile=media.matches;
    body.classList.toggle('mobile-farm-layout',mobile);
    body.classList.toggle('mobile-dpad-enabled',mobile&&padEnabled);
    nav.dataset.mobileOpen=String(mobile&&expanded);
    toggle.setAttribute('aria-expanded',String(mobile&&expanded));
    if(mobile)nav.setAttribute('aria-hidden',String(!expanded));else nav.removeAttribute('aria-hidden');
    dpad.setAttribute('aria-pressed',String(padEnabled));
    dpad.querySelector<HTMLElement>('.mobile-dpad-state')!.textContent=padEnabled?'แสดงอยู่':'ซ่อนอยู่';
  };
  const close=(restoreFocus=false)=>{
    if(!expanded)return;
    if(restoreFocus&&canShow())toggle.focus({preventScroll:true});
    else if(nav.contains(document.activeElement))(document.activeElement as HTMLElement)?.blur();
    expanded=false;paint();
  };
  const open=(keyboard=false)=>{
    if(!canShow())return;
    expanded=true;paint();
    if(keyboard)nav.querySelector<HTMLButtonElement>('[data-action]:not([hidden])')?.focus({preventScroll:true});
  };
  toggle.addEventListener('click',event=>{if(expanded)close(event.detail===0);else open(event.detail===0);});
  nav.addEventListener('click',event=>{
    if(media.matches&&event.target instanceof Element&&event.target.closest('[data-action]'))close(false);
  },true);
  dpad.addEventListener('click',()=>{
    if(!media.matches)return;
    padEnabled=!padEnabled;try{localStorage.setItem(preferenceKey,padEnabled?'on':'off');}catch{/* Local session still works. */}
    paint();close(false);
    window.dispatchEvent(new CustomEvent('softfarm:dpad-change',{detail:padEnabled}));
  });
  document.addEventListener('pointerdown',event=>{
    if(!expanded||!media.matches||!(event.target instanceof Node)||nav.contains(event.target)||toggle.contains(event.target))return;
    close(false);
    // The first outside tap dismisses the popover, not a plot or animal.
    // Prevent accidental tool use or a gesture starting behind the menu.
    if(event.target instanceof Element&&event.target.closest('#game')){
      event.preventDefault();event.stopImmediatePropagation();
    }
  },true);
  document.addEventListener('keydown',event=>{
    if(!expanded||event.key!=='Escape')return;
    event.preventDefault();event.stopImmediatePropagation();close(true);
  },true);
  const syncMode=()=>{if(media.matches&&nav.contains(document.activeElement))(document.activeElement as HTMLElement)?.blur();expanded=false;paint();};
  media.addEventListener('change',syncMode);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close(false);});
  // Only attribute transitions of the real app overlays; no timers, polling,
  // document-wide subtree searches or repeated DOM rebuilds.
  const observer=new MutationObserver(()=>{if(expanded&&!canShow())close(false);});
  observer.observe(body,{attributes:true,attributeFilter:['class']});
  for(const id of ['shop-panel','account-modal','farm-load-status']) {
    const node=document.getElementById(id);if(node)observer.observe(node,{attributes:true,attributeFilter:['hidden']});
  }
  paint();
}
