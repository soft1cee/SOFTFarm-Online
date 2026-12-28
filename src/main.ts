import { version as APP_VERSION } from '../package.json';
import { OUTFITS, isDetailedOutfit, isLegacyOutfit, isNewPremiumOutfit, outfitPreview } from './simulation/outfits';
import { mountSaleSettings, readSales } from './admin/saleSettings';
import { bindSettingForm } from './admin/settingForm';
import './style.css';
import './ui/mobileFarmUi.css';
import { mountMobileFarmUi } from './ui/mobileFarmUi';
import { CROPS, type CropId, type CropLevelCatalog } from './simulation/farming';
import type { AnimalKind, AnimalSettings } from './simulation/management';
import { setupAdminDashboard, suspendAdminDashboard } from './admin/dashboard';
import { startOnlinePresence,stopOnlinePresence } from './services/onlinePresence';
import { stopAdminOnlineActivity } from './admin/onlineActivity';
import { AdaptiveCheck } from './services/networkPolicy';

mountMobileFarmUi();
document.querySelectorAll<HTMLElement>('.app-version').forEach(el=>el.textContent='SOFTFARM v'+APP_VERSION);

const authService = import('./services/farmRepository').then(async ({ FarmRepository }) => {
  const { supabase } = await import('./services/supabase');
  return { repository: new FarmRepository(), supabase };
});

const gate = document.querySelector<HTMLElement>('#start-screen')!;
const form = document.querySelector<HTMLFormElement>('#login-form')!;
const username = document.querySelector<HTMLInputElement>('#gate-username')!;
const password = document.querySelector<HTMLInputElement>('#gate-password')!;
const loginButton = document.querySelector<HTMLButtonElement>('#login-submit')!;
const signupButton = document.querySelector<HTMLButtonElement>('#signup-submit')!;
const gateStatus = document.querySelector<HTMLElement>('#login-status')!;
const gameRoot = document.querySelector<HTMLElement>('#game')!;
const adminRoot=document.querySelector<HTMLElement>('#admin-dashboard')!;
const adminStatus=document.querySelector<HTMLElement>('#admin-status')!;

let runtime: typeof import('./startGame') | null = null;
let enteringGame = false;
let gameReady = false;
let welcomeTimer: number|undefined;
const welcomeHint=document.querySelector<HTMLElement>('.hint')!;

let adminReady = false;
let routingAuth = false;
let authenticating = false;
let authGeneration = 0;
let authUserId: string|undefined;
let preloadFailed=false;
function withEntryDeadline<T>(task:Promise<T>,ms=20000):Promise<T>{
  let timer:number|undefined;
  return Promise.race([task,new Promise<never>((_,reject)=>{timer=window.setTimeout(()=>reject(Error('การเชื่อมต่อใช้เวลานานเกินไป')),ms);})]).finally(()=>window.clearTimeout(timer));
}
const retryEntry=document.querySelector<HTMLButtonElement>('#login-retry')!;
function resetEntryButtons():void {
  loginButton.disabled=false;signupButton.disabled=false;
}
function showEntryFailure(error:unknown,generation:number):void{
  if(generation!==authGeneration)return;
  gate.classList.remove('is-leaving');
  gate.hidden=false;
  gateStatus.textContent='เข้าสู่ระบบแล้ว แต่ยังเปิดเกมไม่สำเร็จ กรุณาลองอีกครั้ง';
  retryEntry.hidden=false;
  resetEntryButtons();
  console.error('Game entry failed',error);
}

async function enterGame(generation:number): Promise<void> {
  if (enteringGame || gameReady || adminReady) return;
  enteringGame = true;
  gateStatus.textContent = 'กำลังเปิดฟาร์ม…';
  loginButton.disabled = true;
  signupButton.disabled = true;
  retryEntry.hidden=true;
  try {
    // Keep the status readable while the first (cold-cache) game bundle loads.
    runtime ??= await withEntryDeadline(import('./startGame'));
    if(generation!==authGeneration)return;
    if(!await withEntryDeadline(runtime.startGame(()=>generation===authGeneration)))return;
    if(generation!==authGeneration)return;
    gate.classList.add('is-leaving');
    gameRoot.classList.remove('game-fade-in');
    void gameRoot.offsetWidth;
    gameRoot.classList.add('game-fade-in');
    document.body.classList.add('game-ready');
    gameReady = true;
    window.setTimeout(() => {
      if(!gameReady||generation!==authGeneration)return;
      gate.hidden = true;
      gate.classList.remove('is-leaving');
      welcomeHint.hidden=false;
      welcomeTimer=window.setTimeout(()=>{welcomeHint.hidden=true;},10000);
    },520);
  } catch (error) {
    if(generation===authGeneration){
      enteringGame=false;
      runtime?.stopGame();
      showEntryFailure(error,generation);
    }
  } finally {
    if(generation===authGeneration&&!gameReady)enteringGame=false;
  }
}

async function showDashboard():Promise<void>{
  adminReady=true;gate.hidden=true;gameRoot.hidden=true;adminRoot.hidden=false;document.body.classList.add('dashboard-ready');
  setupAdminDashboard((await authService).repository);
  adminRoot.classList.remove('dashboard-enter');void adminRoot.offsetWidth;adminRoot.classList.add('dashboard-enter');
  await refreshAdminData();
}

async function routeSignedInUser():Promise<void>{
  if(routingAuth||gameReady||enteringGame||adminReady||!authUserId)return;
  routingAuth=true;const generation=authGeneration;
  retryEntry.hidden=true;loginButton.disabled=true;signupButton.disabled=true;
  gateStatus.textContent='กำลังตรวจสอบบัญชี…';
  try{
    const {repository}=await authService;
    const admin=await withEntryDeadline(repository.isCurrentUserAdmin());
    if(generation!==authGeneration)return;
    if(admin)await showDashboard();else await enterGame(generation);
  }catch(error){showEntryFailure(error,generation);}
  finally{if(generation===authGeneration)routingAuth=false;}
}

async function authenticate(mode: 'login' | 'signup'): Promise<void> {
  if(authenticating||routingAuth||enteringGame||gameReady||adminReady)return;
  authenticating=true;
  loginButton.disabled = true;
  signupButton.disabled = true;
  retryEntry.hidden=true;
  try {
    const { repository, supabase } = await authService;
    if (!supabase) throw new Error('ยังไม่ได้ตั้งค่า Supabase สำหรับ Login');
    gateStatus.textContent = mode === 'login' ? 'กำลังเข้าสู่ระบบ…' : 'กำลังสมัครสมาชิก…';
    const signedUpSession=mode==='signup' ? await repository.signUp(username.value,password.value):false;
    if(!signedUpSession)await repository.signIn(username.value,password.value);
    const {data:{session},error}=await supabase.auth.getSession();
    if(error||!session)throw Error('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
    if(authUserId!==session.user.id){authUserId=session.user.id;++authGeneration;}
    authenticating=false;
    await routeSignedInUser();
  } catch (error) {
    gateStatus.textContent = error instanceof Error ? error.message : 'เข้าสู่ระบบไม่สำเร็จ';
    resetEntryButtons();
  } finally {authenticating=false;}
}
retryEntry.onclick=()=>void routeSignedInUser();
// Vite's stale hashed chunk can no longer be fetched after deployment. A normal
// retry works for account/network errors, but failed dynamic module imports are
// cached by the document. Offer an explicit same-location refresh only then.
window.addEventListener('vite:preloadError',()=>{
  preloadFailed=true;
  retryEntry.textContent='โหลดเกมเวอร์ชันล่าสุด';
  retryEntry.onclick=()=>window.location.reload();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  void authenticate('login');
});
signupButton.addEventListener('click', () => void authenticate('signup'));

function returnToLogin(): void {
  stopAdminOnlineActivity();
  suspendAdminDashboard();
  void stopOnlinePresence(false);
  window.clearTimeout(welcomeTimer);
  welcomeHint.hidden=true;
  if(gameReady)runtime?.stopGame();
  ++authGeneration;authUserId=undefined;routingAuth=false;authenticating=false;retryEntry.hidden=true;
  gameReady = false;
  adminReady=false;
  enteringGame = false;
  document.body.classList.remove('game-ready');
  document.body.classList.remove('dashboard-ready');
  adminRoot.hidden=true;adminRoot.classList.remove('dashboard-enter');gameRoot.hidden=false;
  ++settingsGeneration;loadingSettings=false;adminStatus.textContent='';document.querySelector<HTMLInputElement>('#admin-crop-search')!.value='';
  for(const id of ['admin-crops','admin-tools','admin-animals','admin-upgrades','admin-thief-prices','admin-fish-prices','admin-fishing-gear','admin-wardrobe','admin-fashion-gacha'])document.getElementById(id)?.replaceChildren();
  gameRoot.classList.remove('game-fade-in');
  gate.hidden = false;
  gate.classList.remove('is-leaving');
  document.querySelector<HTMLElement>('#shop-panel')?.setAttribute('hidden', '');
  const accountModal=document.querySelector<HTMLElement>('#account-modal');if(accountModal)accountModal.hidden=true;
  document.querySelectorAll<HTMLDetailsElement>('#farm-actions details').forEach(menu=>menu.open=false);
  password.value = '';
  loginButton.disabled = false;
  signupButton.disabled = false;
  gateStatus.textContent = 'ออกจากระบบแล้ว · เข้าสู่ระบบเพื่อกลับไปยังฟาร์ม';
  username.focus();
}

void authService.then(({ supabase }) => {
  if (!supabase) {
    gateStatus.textContent = 'ตั้งค่า Supabase ก่อนจึงจะเข้าสู่เกมได้';
    loginButton.disabled = true;
    signupButton.disabled = true;
    return;
  }
  const removalClient=supabase;
  let watchedUser:string|undefined;
  let stopWatching=()=>{};
  function watchRemoval(userId:string|undefined):void{
    if(watchedUser===userId)return;
    stopWatching();
    watchedUser=userId;
    if(!userId)return;
    let removed=false;
    const forceLogout=async()=>{
      if(removed||watchedUser!==userId)return;
      removed=true;
      returnToLogin();
      await removalClient.auth.signOut({scope:'local'});
      gateStatus.textContent='บัญชีนี้ถูกลบแล้ว กรุณาสมัครสมาชิกใหม่';
    };
    const checks=new AdaptiveCheck(4_000,30_000);
    let stopped=false;
    const listeners=new AbortController();
    const check=async()=>{
      if(stopped||removed||watchedUser!==userId)return;
      const generation=checks.begin(Date.now());if(generation===undefined)return;
      let failed=false;
      try{
        const {data,error}=await removalClient.from('farm_removed_accounts').select('user_id').eq('user_id',userId).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
        failed=!!error;
        if(!stopped&&!error&&data)await forceLogout();
      }catch{failed=true;}
      finally{checks.finish(generation,Date.now(),failed);}
    };
    const recheck=()=>{if(stopped)return;checks.request();void check();};
    const channel=removalClient.channel('account-removal:'+userId).on('postgres_changes',
      {event:'INSERT',schema:'public',table:'farm_removed_accounts',filter:'user_id=eq.'+userId},
      ()=>void forceLogout()).subscribe(status=>{
        if(stopped)return;
        checks.setConnected(status==='SUBSCRIBED');recheck();
      });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck();},{signal:listeners.signal});
    window.addEventListener('online',recheck,{signal:listeners.signal});
    window.addEventListener('pageshow',recheck,{signal:listeners.signal});
    // The timer only evaluates the deadline; it does not send an API request every second.
    const timer=window.setInterval(()=>void check(),1000);
    stopWatching=()=>{stopped=true;checks.reset();listeners.abort();window.clearInterval(timer);void removalClient.removeChannel(channel);};
    void check();
  }
  supabase.auth.onAuthStateChange((event, session) => {
    window.setTimeout(()=>{
      watchRemoval(session?.user.id);
      if(session)startOnlinePresence(removalClient,session.user.id);
      else void stopOnlinePresence(false);
    },0);
    if(event==='SIGNED_OUT'){returnToLogin();return;}
    if(session){
      if(authUserId!==session.user.id){authUserId=session.user.id;++authGeneration;}
      // Do not start authenticated network work inside GoTrue's callback/lock.
      if(!authenticating)window.setTimeout(()=>void routeSignedInUser(),0);
    }
  });
  void supabase.auth.getSession().then(({ data, error }) => {
    if (error) gateStatus.textContent = 'ตรวจสอบ Session ไม่สำเร็จ · ลอง Login อีกครั้ง';
    else if (data.session) {startOnlinePresence(removalClient,data.session.user.id);if(authUserId!==data.session.user.id){authUserId=data.session.user.id;++authGeneration;}if(!authenticating)void routeSignedInUser();}
    else if (!enteringGame&&!routingAuth&&!authenticating&&!authUserId) gateStatus.textContent = 'เข้าสู่ระบบเพื่อเริ่มเล่นฟาร์ม';
  }).catch(() => {
    if (!enteringGame) gateStatus.textContent = 'ตรวจสอบ Session ไม่สำเร็จ · เข้าสู่ระบบเพื่อเริ่มเล่น';
  });
  window.setTimeout(() => {
    if (!gameReady && !enteringGame && gateStatus.textContent === 'กำลังตรวจสอบบัญชี…') {
      gateStatus.textContent = 'ยังตรวจสอบ Session ไม่เสร็จ · คุณสามารถลองเข้าสู่ระบบได้';
    }
  }, 6000);
}).catch(error => {
  gateStatus.textContent = error instanceof Error ? error.message : 'โหลดระบบ Login ไม่สำเร็จ';
  loginButton.disabled = true;
  signupButton.disabled = true;
  if(preloadFailed)retryEntry.hidden=false;
});

const cropHost=document.querySelector<HTMLElement>('#admin-crops')!;
const toolHost=document.querySelector<HTMLElement>('#admin-tools')!;
const animalHost=document.querySelector<HTMLElement>('#admin-animals')!;
function renderUpgradeAdmin(prices:Record<string,number>,repository:import('./services/farmRepository').FarmRepository):void{
  const host=document.querySelector<HTMLElement>('#admin-upgrades')!;host.replaceChildren();
  const wardrobe=document.querySelector<HTMLElement>('#admin-wardrobe')!;wardrobe.replaceChildren();
  document.querySelector('#admin-thief-prices')?.replaceChildren();
  document.querySelector('#admin-fish-prices')?.replaceChildren();
  document.querySelector('#admin-fishing-gear')?.replaceChildren();
  const fashionHost=document.querySelector<HTMLElement>('#admin-fashion-gacha')!;fashionHost.replaceChildren();
  const fashionForm=document.createElement('form');fashionForm.className='admin-crop-row';fashionForm.dataset.sale='gear:fashion-gacha';
  const fashionTitle=document.createElement('strong');fashionTitle.textContent='กล่องสุ่ม · 50 ชิ้น';
  const fashionField=document.createElement('label');fashionField.textContent='ราคาต่อกล่อง (เหรียญ)';
  const fashionInput=document.createElement('input');fashionInput.type='number';fashionInput.min='1';fashionInput.step='1';fashionInput.required=true;fashionInput.max='1000000000';fashionInput.placeholder='ยังไม่ได้ตั้งราคา';
  const configured=Number.isSafeInteger(prices['fashion-gacha'])&&prices['fashion-gacha']!>0;
  fashionInput.value=configured?String(prices['fashion-gacha']):'';fashionForm.dataset.priceConfigured=String(configured);fashionField.append(fashionInput);
  const fashionSave=document.createElement('button');fashionSave.type='submit';fashionSave.textContent='บันทึก';
  const fashionNote=document.createElement('p');fashionNote.className='admin-fine-print';fashionNote.textContent='ปิดขาย: เฉพาะแอดมินในเกมหรือแอดมินแดชบอร์ดเท่านั้นที่เปิดกล่องทดสอบได้หลังตั้งราคา · เปิดขาย: ผู้เล่นทุกคนที่มีเหรียญพอ';
  fashionForm.append(fashionTitle,fashionField,fashionSave);bindSettingForm(fashionForm,async()=>{await repository.updateUpgradePrice('fashion-gacha',Number(fashionInput.value));fashionForm.dataset.priceConfigured='true';const sale=fashionForm.querySelector<HTMLInputElement>('input[type=checkbox]');if(sale)sale.disabled=false;});
  fashionHost.append(fashionNote,fashionForm);

  for(const [key,label] of [['house-2','บ้านระดับ 2'],['house-3','บ้านระดับ 3'],['house-4','บ้านระดับ 4'],['house-5','บ้านระดับ 5'],...Array.from({length:5},(_,i)=>['house-'+(i+6),'บ้านระดับ '+(i+6)]),...Object.entries(OUTFITS).filter(([id])=>!isLegacyOutfit(id)).map(([id,name])=>['character-'+id,name]),...CROPS.map(c=>['crop-thief-'+c.id,'ที่ขโมย'+c.name]),['fish-carp','ปลาตะเพียน'],['fish-snakehead','ปลาช่อน'],['fish-tilapia','ปลาทับทิม'],['wooden-rod','เบ็ดตกปลาไม้'],['fishing-bait','เหยื่อตกปลา']]){
    const form=document.createElement('form');form.className='admin-crop-row';
    const title=document.createElement('strong');title.textContent=label!;
    const field=document.createElement('label');field.textContent='ราคา';
    const input=document.createElement('input');input.type='number';input.min='0';input.step='1';input.required=true;input.value=String(prices[key!]??0);field.append(input);
    const button=document.createElement('button');button.type='submit';button.textContent='บันทึก';
    const newHouse=/^house-(6|7|8|9|10)$/.test(key!);
    if(key!.startsWith('house-')){
      form.dataset.sale='house:'+key;
      if(newHouse){input.min='1';input.max='2147483647';const configured=Number.isSafeInteger(prices[key!])&&prices[key!]>0;form.dataset.priceConfigured=String(configured);input.value=configured?String(prices[key!]):'';input.placeholder='ยังไม่ได้กำหนดราคา';}
    }
    const fishingGear=key==='wooden-rod'||key==='fishing-bait';
    if(fishingGear)form.dataset.sale='gear:'+key;
    if(key!.startsWith('fish-'))form.dataset.sale='product:'+key;
    if(key!.startsWith('crop-thief-'))form.dataset.sale='thief:'+key!.slice(11);
    if(key!.startsWith('character-')){
      const id=key!.slice(10);
      if(isNewPremiumOutfit(id)&&prices[key!]===undefined){input.value='';input.placeholder='ยังไม่ได้ตั้งราคา';}
      const preview=document.createElement('span');preview.className='admin-character-preview';
      preview.style.backgroundImage='url('+outfitPreview(id)+')';
      if(isDetailedOutfit(id))preview.classList.add('full');
      title.prepend(preview);
      if(id.startsWith('owner-'))form.dataset.sale='character:'+id;
      else { title.append(' · ฟรี'); const tile=document.createElement('div');tile.className='admin-free-character';tile.append(title);wardrobe.append(tile);continue; }
    }
    form.append(title,field,button);bindSettingForm(form,async()=>{await repository.updateUpgradePrice(key!,Number(input.value));if(newHouse){form.dataset.priceConfigured='true';const sale=form.querySelector<HTMLInputElement>('input[type=checkbox]');if(sale)sale.disabled=false;}});
    (fishingGear?document.querySelector<HTMLElement>('#admin-fishing-gear')!:key!.startsWith('fish-')?document.querySelector<HTMLElement>('#admin-fish-prices')!:key!.startsWith('crop-thief-')?document.querySelector<HTMLElement>('#admin-thief-prices')!:key!.startsWith('character-')?wardrobe:host).append(form);
  }

}
function renderAnimalRows(settings:AnimalSettings):void{
  animalHost.replaceChildren();
  const labels:Record<AnimalKind,string>={chicken:'🐔 ไก่ → ไข่',pig:'🐖 หมู → เบคอน',cow:'🐄 วัว → นมวัว'};
  for(const kind of ['chicken','pig','cow'] as const){const row=document.createElement('form');row.className='admin-crop-row';const title=document.createElement('strong');title.textContent=labels[kind];row.dataset.sale='animal:'+kind+' product:'+({chicken:'egg',pig:'bacon',cow:'milk'})[kind];row.append(title);
    for(const [key,label,value,step] of [['price','ราคาซื้อ',settings[kind].price,'1'],['productionMinutes','ผลิต (นาที)',settings[kind].productionMinutes,'0.01'],['sellPrice','ราคาขาย',settings[kind].sellPrice,'1'],['feedCropCost','วัตถุดิบต่ออาหาร 1 ถุง',settings[kind].feedCropCost,'1']] as const){const field=document.createElement('label'),input=document.createElement('input');field.textContent=label;input.type='number';input.min=key==='productionMinutes'?'0.01':key==='feedCropCost'?'1':'0';input.step=step;input.required=true;input.value=String(value);input.dataset.animalSetting=key;field.append(input);row.append(field);}
    const save=document.createElement('button');save.type='submit';save.textContent='บันทึก';row.append(save);bindSettingForm(row,()=>saveAnimalSetting(row,kind));animalHost.append(row);
  }
}
function renderCropRows(catalog:CropLevelCatalog):void{
  cropHost.replaceChildren();
  for(const crop of CROPS){
    const group=document.createElement('details');group.className='admin-crop-group';group.dataset.cropName=crop.name;group.dataset.cropId=crop.id;
    const summary=document.createElement('summary'),label=document.createElement('span'),count=document.createElement('small');label.textContent=`🌱 ${crop.name}`;count.textContent='ตั้งค่า 5 ระดับ';summary.append(label,count);group.append(summary);
    const levels=document.createElement('div');levels.className='admin-level-list';
    for(let level=1;level<=5;level++){const id=`${crop.id}-lv${level}`,value=catalog[id],row=document.createElement('form');row.className='admin-crop-row';row.dataset.crop=crop.id;row.dataset.level=String(level);row.dataset.sale='seed:'+id+(level===1?' product:'+crop.id:'');
      const name=document.createElement('strong');name.textContent=`Lv.${level}`;row.append(name);
      for(const [key,fieldLabel,number] of [['seedPrice','ราคาเมล็ด',value?.seedPrice??crop.baseSeedPrice*level*level],['sellPrice','ราคาขาย/ชิ้น',value?.sellPrice??crop.baseSellPrice*level],['growthMinutes','โต (นาที)',value?.growthMinutes??crop.baseGrowthMs/60000*(1-(level-1)*.12)],['yieldMultiplier','ผลผลิต (ชิ้น)',value?.yieldMultiplier??level+1]] as const){const field=document.createElement('label'),input=document.createElement('input');field.textContent=fieldLabel;input.type='number';input.min=key==='growthMinutes'||key==='yieldMultiplier'?'0.01':'0';input.step=key==='growthMinutes'||key==='yieldMultiplier'?'0.01':'1';input.value=String(number);input.dataset.setting=key;input.required=true;field.append(input);row.append(field);}
      const save=document.createElement('button');save.type='submit';save.textContent='บันทึก';row.append(save);bindSettingForm(row,()=>saveCropSetting(row,crop.id,level));levels.append(row);
    }
    group.append(levels);cropHost.append(group);
  }
}
function renderHoeRows(prices:Record<'stone'|'iron'|'diamond',number>):void{
  toolHost.replaceChildren();
  for(const [id,name] of [['stone','จอบหิน'],['iron','จอบเหล็ก'],['diamond','จอบเพชร']] as const){const row=document.createElement('form');row.className='admin-crop-row';const label=document.createElement('strong');label.textContent=name;const field=document.createElement('label'),input=document.createElement('input');field.textContent='ราคาซื้อ';input.type='number';input.min='0';input.step='1';input.required=true;input.value=String(prices[id]);input.dataset.price='true';field.append(input);const save=document.createElement('button');save.type='submit';save.textContent='บันทึก';row.dataset.sale='hoe:'+id;row.append(label,field,save);bindSettingForm(row,()=>saveHoePrice(row,id));toolHost.append(row);}
}
let loadingSettings=false;let settingsGeneration=0;
const refreshButton=document.querySelector<HTMLButtonElement>('#admin-refresh')!;
function filterCrops():void{
  const filter=document.querySelector<HTMLInputElement>('#admin-crop-search')!.value.trim().toLowerCase();
  const groups=[...cropHost.querySelectorAll<HTMLElement>('.admin-crop-group')];
  groups.forEach(group=>group.hidden=!((group.dataset.cropName??'')+' '+(group.dataset.cropId??'')).toLowerCase().includes(filter));
  document.querySelector<HTMLElement>('#admin-crop-empty')!.hidden=!groups.length||groups.some(group=>!group.hidden);
}
document.querySelector<HTMLInputElement>('#admin-crop-search')!.oninput=filterCrops;
async function refreshAdminData():Promise<void>{
  if(loadingSettings)return;
  if(adminRoot.querySelector('[data-busy="true"],[data-sale-busy="true"]')){adminStatus.textContent='รอให้บันทึกเสร็จก่อนโหลดใหม่';return;}
  if(adminRoot.querySelector('[data-dirty="true"]')&&!window.confirm('มีค่าที่ยังไม่บันทึก ต้องการทิ้งและโหลดค่าใหม่หรือไม่?'))return;
  loadingSettings=true;const generation=++settingsGeneration;refreshButton.disabled=true;adminStatus.classList.remove('admin-global-error');adminStatus.textContent='กำลังโหลดค่าตั้ง…';
  try{
    const {repository}=await authService;
    if(!await repository.isCurrentUserAdmin())throw new Error('บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล');
    const [cropSettings,hoePrices,animalSettings,prices,sales]=await Promise.all([repository.cropLevelCatalog(),repository.hoePrices(),repository.animalSettings(),repository.upgradePrices(),readSales()]);
    if(!adminReady||generation!==settingsGeneration)return;
    renderCropRows(cropSettings);renderHoeRows(hoePrices);renderAnimalRows(animalSettings);renderUpgradeAdmin(prices,repository);
    mountSaleSettings(adminRoot,sales);filterCrops();
    adminStatus.textContent='โหลดค่าตั้งล่าสุดแล้ว';
  }catch(error){if(generation===settingsGeneration){adminStatus.classList.add('admin-global-error');adminStatus.textContent=error instanceof Error?error.message:'โหลดข้อมูลผู้ดูแลไม่สำเร็จ · ลองโหลดใหม่';}}
  finally{if(generation===settingsGeneration){loadingSettings=false;refreshButton.disabled=false;}}
}
async function saveAnimalSetting(row:HTMLFormElement,kind:AnimalKind):Promise<void>{
  const input=(key:string)=>Number(row.querySelector<HTMLInputElement>(`[data-animal-setting="${key}"]`)!.value);
  const {repository}=await authService;
  await repository.updateAnimalSetting(kind,{price:input('price'),productionMinutes:input('productionMinutes'),sellPrice:input('sellPrice'),feedCropCost:input('feedCropCost')});
}
async function saveHoePrice(row:HTMLFormElement,hoeId:'stone'|'iron'|'diamond'):Promise<void>{
  const price=Number(row.querySelector<HTMLInputElement>('[data-price]')!.value);
  const {repository}=await authService;await repository.updateHoePrice(hoeId,price);
}
async function saveCropSetting(row:HTMLFormElement,cropId:CropId,level:number):Promise<void>{
  const input=(key:string)=>Number(row.querySelector<HTMLInputElement>(`[data-setting="${key}"]`)!.value);
  const {repository}=await authService;await repository.updateCropLevelSetting(cropId,level,{seedPrice:input('seedPrice'),sellPrice:input('sellPrice'),growthMinutes:input('growthMinutes'),yieldMultiplier:input('yieldMultiplier')});
}
refreshButton.onclick=()=>void refreshAdminData();
// The authenticated admin can enter their own farm for closed-sale testing.
// Refreshing the page returns to the normal dashboard route; never change roles.
document.querySelector<HTMLButtonElement>('#admin-play-test')!.onclick=async()=>{
  const button=document.querySelector<HTMLButtonElement>('#admin-play-test')!;
  if(!adminReady||button.disabled||loadingSettings||adminRoot.querySelector('[data-busy="true"],[data-sale-busy="true"]'))return;
  if(adminRoot.querySelector('[data-dirty="true"]')&&!window.confirm('มีค่าที่ยังไม่บันทึก ต้องการเข้าเกมโดยไม่บันทึกหรือไม่?'))return;
  button.disabled=true;const generation=authGeneration;
  try{
    const {repository}=await authService;if(!await repository.isCurrentUserAdmin()||generation!==authGeneration||!adminReady)throw Error('บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล');
    suspendAdminDashboard();stopAdminOnlineActivity();++settingsGeneration;loadingSettings=false;adminReady=false;adminRoot.hidden=true;gameRoot.hidden=false;document.body.classList.remove('dashboard-ready');gate.hidden=false;
    await enterGame(generation);
  }catch(error){if(generation===authGeneration)adminStatus.textContent=error instanceof Error?error.message:'เข้าเกมเพื่อทดสอบไม่สำเร็จ';}
  finally{button.disabled=false;}
};

document.querySelector<HTMLButtonElement>('#admin-logout')!.onclick=async()=>{
  if(adminRoot.querySelector('[data-busy="true"],[data-sale-busy="true"]')){adminStatus.classList.add('admin-global-error');adminStatus.textContent='รอให้บันทึกเสร็จก่อนออกจากระบบ';return;}
  if(adminRoot.querySelector('[data-dirty="true"]')&&!window.confirm('มีค่าที่ยังไม่บันทึก ต้องการออกจากระบบหรือไม่?'))return;
  try{const {repository}=await authService;await repository.signOut();}catch(error){adminStatus.classList.add('admin-global-error');adminStatus.textContent=error instanceof Error?error.message:'ออกจากระบบไม่สำเร็จ';}
};

window.addEventListener('beforeunload',event=>{
  if(adminReady&&adminRoot.querySelector('[data-dirty="true"],[data-busy="true"],[data-sale-busy="true"]')){
    event.preventDefault();event.returnValue='';
  }
});
