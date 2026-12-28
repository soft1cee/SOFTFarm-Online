import './friendAutocomplete.css';

const VALID=/^[a-z0-9_]{3,20}$/;
export function bindFriendAutocomplete(input:HTMLInputElement,search:(query:string,signal:AbortSignal)=>Promise<string[]>){
 const modal=input.closest<HTMLElement>('#account-modal')!,section=input.closest<HTMLElement>('#friends-section')!;
 const list=document.createElement('div');list.id='friend-suggestions';list.setAttribute('role','listbox');list.hidden=true;
 input.parentElement!.after(list);input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',list.id);input.setAttribute('aria-expanded','false');
 let timer:number|undefined,controller:AbortController|undefined,version=0,values:string[]=[],active=-1,selected='';
 const events=new AbortController(),signal=events.signal;
 function clear(){
  version++;window.clearTimeout(timer);controller?.abort();controller=undefined;values=[];active=-1;
  list.hidden=true;list.replaceChildren();input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
 }
 function visible(){return !modal.hidden&&!section.hidden&&document.activeElement===input;}
 function select(value:string){
  input.value=value;selected=value;clear();input.focus();
 }
 function highlight(index:number){
  active=index;
  [...list.children].forEach((child,i)=>child.setAttribute('aria-selected',String(i===active)));
  const option=list.children[active] as HTMLElement|undefined;
  if(option){input.setAttribute('aria-activedescendant',option.id);option.scrollIntoView({block:'nearest'});}
 }
 function render(names:string[]){
  values=names;active=-1;list.replaceChildren();
  if(!names.length){list.hidden=true;return;}
  names.forEach((name,index)=>{
   const option=document.createElement('button');option.type='button';option.id='friend-suggestion-'+index;option.setAttribute('role','option');option.setAttribute('aria-selected','false');option.tabIndex=-1;option.textContent=name;
   option.addEventListener('pointerdown',event=>{event.preventDefault();});
   option.onclick=()=>select(name);list.append(option);
  });
  list.hidden=false;input.setAttribute('aria-expanded','true');
 }
 function schedule(){
  clear();const query=input.value.trim().toLowerCase();
  if(!visible()||query===selected||!VALID.test(query))return;
  const generation=version;
  timer=window.setTimeout(async()=>{
   if(generation!==version||!visible())return;
   const request=new AbortController();controller=request;
   try{
    const names=await search(query,request.signal);
    if(generation!==version||request.signal.aborted||!visible()||input.value.trim().toLowerCase()!==query)return;
    render([...new Set(names)].filter(n=>VALID.test(n)&&n.includes(query)).slice(0,8));
   }catch{/* exact username entry remains available if search fails */}
   finally{if(controller===request)controller=undefined;}
  },350);
 }
 input.addEventListener('input',()=>{selected='';schedule();},{signal});
 input.addEventListener('compositionstart',clear,{signal});
 input.addEventListener('compositionend',schedule,{signal});
 input.addEventListener('focus',schedule,{signal});
 input.addEventListener('blur',()=>{window.setTimeout(()=>{if(!list.contains(document.activeElement))clear();},0);},{signal});
 modal.addEventListener('accounttabchange',clear,{signal});
 const observer=new MutationObserver(()=>{if(modal.hidden||section.hidden)clear();});
 observer.observe(modal,{attributes:true,attributeFilter:['hidden']});observer.observe(section,{attributes:true,attributeFilter:['hidden']});
 // The game's global capture handler delegates keyboard events explicitly.
 input.onkeydown=event=>{
  if(event.isComposing)return;
  if(event.key==='ArrowDown'&&values.length){event.preventDefault();highlight((active+1)%values.length);}
  else if(event.key==='ArrowUp'&&values.length){event.preventDefault();highlight(active<=0?values.length-1:active-1);}
  else if(event.key==='Enter'){event.preventDefault();if(active>=0&&values[active])select(values[active]!);else if(values.length===1)select(values[0]!);}
  else if(event.key==='Escape'&&!list.hidden){event.preventDefault();clear();}
 };
 return {clear,destroy(){clear();events.abort();observer.disconnect();input.onkeydown=null;list.remove();}};
}
