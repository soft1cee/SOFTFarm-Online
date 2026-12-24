import Phaser from 'phaser';
import { MAP_COLUMNS, MAP_HEIGHT, MAP_ROWS, MAP_WIDTH, TILE_SIZE, tileToWorld, worldToTile } from '../world/topDown';
import { move, type Rect } from '../simulation/movement';
import { CROPS, HOES, SEEDS, FarmingState, cropName, type CropStage, type Tool } from '../simulation/farming';
import { FarmManagement, type AnimalKind } from '../simulation/management';
import { FarmRepository, type FarmSnapshot } from '../services/farmRepository';
import { supabase } from '../services/supabase';
import { normalizeFarmSnapshot } from '../services/normalizeFarm';

type TouchDirection = 'up'|'down'|'left'|'right';
const ANIMAL_PENS:Record<AnimalKind,{top:number;bottom:number;label:string;icon:string}>= {
  chicken:{top:6,bottom:16,label:'เล้าไก่',icon:'chicken'},
  pig:{top:18,bottom:28,label:'คอกหมู',icon:'pig'},
  cow:{top:30,bottom:40,label:'คอกวัว',icon:'cow'},
};

export class FarmScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private blockers: Rect[] = [];
  private animalLocks:Partial<Record<AnimalKind,Phaser.GameObjects.Container>>={};
  private animalGateViews:Partial<Record<AnimalKind,Phaser.GameObjects.Graphics>>={};
  private animalGateBlockers:Partial<Record<AnimalKind,Rect>>={};
  private animalViews=new Map<number,Phaser.GameObjects.Container>();
  private position = { x: 0, y: 0 };
  private movementBeforeFarmReady={x:0,y:0};
  private direction = 'south';
  private farm = new FarmingState();
  private hoePrices:Record<'stone'|'iron'|'diamond',number>={stone:HOES.stone.price,iron:HOES.iron.price,diamond:HOES.diamond.price};
  private animalPrices:Record<AnimalKind,number>={chicken:100,pig:300,cow:180};
  private plotViews = new Map<string, Phaser.GameObjects.Container>();
  private plotStages = new Map<string, CropStage | null>();
  private nextCropRefresh = 0;
  private nextHudRefresh = 0;
  private activePanel: 'shop'|'market'|'factory'|'inventory'|null = null;
  private shopTab: 'seeds'|'tools'|'animals'|'factory' = 'seeds';
  private shopCrop: 'turnip'|'carrot'|'potato'|'tomato'|'pumpkin' = 'turnip';
  private hoveredPlot: { col: number; row: number } | null = null;
  private hoveredAnimal:number|null=null;
  private saveTimer?: number;
  private savePromise?: Promise<void>;
  private saveDirty = false;
  private readonly saveSource=crypto.randomUUID();
  private menuBlocked=false;
  private farmReady = false;
  private farmLoading = false;
  private openToolDropdown: 'hoe'|'seed'|'feed'|null = null;
  private selectedFeedKind:AnimalKind='chicken';
  private touchPointers = new Map<number,TouchDirection>();
  private touchAxes = { x:0, y:0 };
  private touchAbort?: AbortController;
  private catalogChannel?: ReturnType<NonNullable<typeof supabase>['channel']>;
  private farmChannel?: ReturnType<NonNullable<typeof supabase>['channel']>;
  private farmHud!: HTMLElement;
  private management = new FarmManagement();
  private repository = new FarmRepository();
  private authStatus!: HTMLElement;
  private coopOwner:string|null=null;
  private coopGuest=false;
  private ownSnapshot:FarmSnapshot|null=null;
  private guestAnimals:FarmSnapshot['animals']=[];
  private coopChannel:ReturnType<NonNullable<typeof supabase>['channel']>|null=null;
  private coopHeartbeat:number|undefined;
  private coopId='';
  private coopName='';
  private peerTargets=new Map<string,{x:number;y:number;at:number;moving:boolean}>();
  private peers=new Map<string,Phaser.GameObjects.Sprite>();
  private peerLabels=new Map<string,Phaser.GameObjects.Text>();
  private coopActBusy=false;
  private houseLevel=1;
  private guestHouseLevel=1;
  private houseView?:Phaser.GameObjects.Container;
  private houseBlocker?:Rect;
  private coopLastPosition=0;
  constructor() { super('farm'); }

  preload(): void {
    this.load.spritesheet('farmer', '/assets/characters/farmer.png', { frameWidth: 32, frameHeight: 48 });
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#25452e');
    this.drawGround(); this.drawDecor(); this.drawHouse(); this.createPlayer();
    this.farmHud = document.querySelector('#farm-hud')!;
    this.authStatus=document.querySelector('#auth-status')!;
    this.bindAuthUi();
    this.bindAccountModal();
    this.bindCoop();
    this.bindRealtime();
    this.refreshHud();
    this.input.keyboard!.on('keydown-SPACE', () => this.useTool());
    this.input.keyboard!.on('keydown-ONE', () => this.selectTool('hoe'));
    this.input.keyboard!.on('keydown-TWO', () => this.selectTool('seed'));
    this.input.keyboard!.on('keydown-THREE', () => this.selectTool('water'));
    this.input.keyboard!.on('keydown-FOUR', () => this.selectTool('harvest'));
    this.input.keyboard!.on('keydown-FIVE', () => this.selectTool('feed'));
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => { if (!pointer.rightButtonDown()) this.useTool(pointer); });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => this.updateHoveredCrop(pointer));
    // Capture the movement keys so arrow keys never scroll the browser, and
    // clear held keys if the tab loses focus before Phaser receives keyup.
    this.keys = this.input.keyboard!.addKeys({ up: 'W', down: 'S', left: 'A', right: 'D', up2: 'UP', down2: 'DOWN', left2: 'LEFT', right2: 'RIGHT' }, true) as Record<string, Phaser.Input.Keyboard.Key>;
    const resetKeyboard = (): void => { this.input.keyboard?.resetKeys(); };
    const isEditing = (target:EventTarget|null):boolean => target instanceof HTMLElement &&
      (target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable="true"]'));
    // Keep Phaser's global key captures away from text fields, including
    // Space and arrows. Leave the browser's default text editing intact.
    const protectTextInput = (event:KeyboardEvent):void => {
      if(event.key==='Escape'&&this.isGameMenuOpen()){
        document.querySelector<HTMLElement>('#account-modal')!.hidden=true;
        document.querySelector<HTMLElement>('#shop-panel')!.hidden=true;this.activePanel=null;
        (document.activeElement as HTMLElement|null)?.blur();event.stopPropagation();return;
      }
      if(isEditing(event.target)){resetKeyboard();event.stopPropagation();}
    };
    const syncKeyboardFocus = ():void => {
      const editing=isEditing(document.activeElement)||this.isGameMenuOpen();
      resetKeyboard();
      if(this.input.keyboard){this.input.keyboard.enabled=!editing;this.input.keyboard.manager.preventDefault=!editing;}
    };
    const resetOnEdit = ():void => {syncKeyboardFocus();};
    const onFocusOut = ():void => {queueMicrotask(syncKeyboardFocus);};
    document.addEventListener('keydown',protectTextInput,true);
    document.addEventListener('keyup',protectTextInput,true);
    document.addEventListener('focusin',resetOnEdit,true);
    document.addEventListener('focusout',onFocusOut,true);
    window.addEventListener('blur', resetKeyboard);
    document.addEventListener('visibilitychange', resetKeyboard);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('blur', resetKeyboard);
      document.removeEventListener('visibilitychange', resetKeyboard);
      document.removeEventListener('keydown',protectTextInput,true);
      document.removeEventListener('keyup',protectTextInput,true);
      document.removeEventListener('focusin',resetOnEdit,true);
      document.removeEventListener('focusout',onFocusOut,true);
    });
    this.bindTouchControls();
    this.cameras.main.setBounds(0,0,MAP_WIDTH,MAP_HEIGHT);
    this.resizeCamera(this.scale.gameSize);
    this.cameras.main.startFollow(this.player,true,.08,.08);
    this.scale.on('resize',this.resizeCamera,this);
    this.input.on('wheel',(_p:unknown,_o:unknown,_dx:number,dy:number)=>this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom-dy*.001,this.minimumZoom(),1.8)));
    const retry=document.querySelector<HTMLButtonElement>('#farm-load-retry')!;
    retry.onclick=()=>void this.initializeFarm();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{retry.onclick=null;document.querySelector<HTMLElement>('#farm-load-status')!.hidden=true;});
    void this.initializeFarm();
  }

  private async initializeFarm():Promise<void>{
    if(!supabase){this.farmReady=true;return;}
    if(this.farmLoading||this.farmReady)return;
    this.farmLoading=true;
    const status=document.querySelector<HTMLElement>('#farm-load-status')!,message=document.querySelector<HTMLElement>('#farm-load-message')!,retry=document.querySelector<HTMLButtonElement>('#farm-load-retry')!;
    status.hidden=false;retry.hidden=true;message.textContent='กำลังโหลดฟาร์มของคุณ…';
    let timeout:number|undefined;
    try{
      const saved=await Promise.race([this.repository.load(),new Promise<never>((_,reject)=>{
        timeout=window.setTimeout(()=>reject(new Error('การเชื่อมต่อใช้เวลานานเกินไป')),15000);
      })]);
      if(timeout!==undefined)window.clearTimeout(timeout);
      if(saved){this.restore(saved);this.authStatus.textContent='โหลดฟาร์มที่บันทึกไว้แล้ว';}
      else{await this.repository.save(this.snapshot());this.authStatus.textContent='สร้างฟาร์มใหม่และบันทึกแล้ว';}
      this.farmReady=true;
      status.hidden=true;
      const room=await this.repository.ownRoom().catch(()=>null);
      if(room&&!this.coopOwner)await this.connectCoop(room,false);
      this.scheduleAutoSave();
    }catch(error){
      this.authStatus.textContent=error instanceof Error?`โหลดฟาร์มไม่สำเร็จ · ${error.message}`:'โหลดฟาร์มไม่สำเร็จ';
      if(!this.farmReady){status.hidden=false;message.textContent='โหลดฟาร์มไม่สำเร็จ ข้อมูลเดิมยังไม่ถูกเขียนทับ';retry.hidden=false;}
      // Keep the default state from being written over a real save if loading failed.
    }finally{if(timeout!==undefined)window.clearTimeout(timeout);this.farmLoading=false;}
  }

  private resizeCamera(size:Phaser.Structs.Size):void {
    const camera=this.cameras.main,minimum=Math.max(size.width/MAP_WIDTH,size.height/MAP_HEIGHT);
    camera.setZoom(Phaser.Math.Clamp(camera.zoom||minimum,minimum,1.8));
    camera.centerOn(Phaser.Math.Clamp(camera.midPoint.x,0,MAP_WIDTH),Phaser.Math.Clamp(camera.midPoint.y,0,MAP_HEIGHT));
  }
  private minimumZoom():number{return Math.max(this.scale.gameSize.width/MAP_WIDTH,this.scale.gameSize.height/MAP_HEIGHT);}

  private bindTouchControls():void{
    this.touchAbort?.abort();
    const controller=new AbortController();this.touchAbort=controller;
    const controls=document.querySelector<HTMLElement>('#touch-controls');
    if(!controls)return;
    const refreshAxes=()=>{
      const held=new Set(this.touchPointers.values());
      this.touchAxes={x:Number(held.has('right'))-Number(held.has('left')),y:Number(held.has('down'))-Number(held.has('up'))};
    };
    controls.querySelectorAll<HTMLButtonElement>('[data-move]').forEach(button=>{
      const direction=button.dataset.move as TouchDirection;
      const release=(event:PointerEvent)=>{event.preventDefault();event.stopPropagation();this.touchPointers.delete(event.pointerId);button.classList.remove('pressed');refreshAxes();};
      button.addEventListener('pointerdown',event=>{
        event.preventDefault();event.stopPropagation();
        this.touchPointers.set(event.pointerId,direction);button.classList.add('pressed');refreshAxes();
        try{button.setPointerCapture(event.pointerId);}catch{/* Pointer may already have ended. */}
      },{signal:controller.signal});
      button.addEventListener('pointerup',release,{signal:controller.signal});
      button.addEventListener('pointercancel',release,{signal:controller.signal});
      button.addEventListener('lostpointercapture',release,{signal:controller.signal});
      button.addEventListener('contextmenu',event=>event.preventDefault(),{signal:controller.signal});
    });
    controls.querySelector<HTMLButtonElement>('#touch-use')?.addEventListener('pointerdown',event=>{
      event.preventDefault();event.stopPropagation();this.useTool();
    },{signal:controller.signal});
    window.addEventListener('blur',()=>{this.touchPointers.clear();this.touchAxes={x:0,y:0};controls.querySelectorAll('.pressed').forEach(button=>button.classList.remove('pressed'));},{signal:controller.signal});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{controller.abort();this.touchPointers.clear();this.touchAxes={x:0,y:0};});
  }

  private bindAuthUi():void {
    const run=async(action:()=>Promise<void>)=>{this.authStatus.textContent='กำลังทำรายการ…';try{await action();}catch(error){this.authStatus.textContent=error instanceof Error?error.message:'เกิดข้อผิดพลาด';}};
    document.querySelector('#auth-logout')!.addEventListener('click',()=>void run(async()=>{await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกฟาร์มไม่สำเร็จ จึงยังออกจากระบบไม่ได้');await this.repository.signOut();this.authStatus.textContent='ออกจากระบบแล้ว';}));
    document.querySelector('#auth-save')!.addEventListener('click',()=>void run(async()=>{if(!this.farmReady)throw new Error('กำลังโหลดฟาร์ม กรุณารอสักครู่');this.scheduleAutoSave();await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกไม่สำเร็จ');this.authStatus.textContent='บันทึกฟาร์มบน Supabase แล้ว';}));
    document.querySelector('#auth-load')!.addEventListener('click',()=>void run(async()=>{const snapshot=await this.repository.load();if(!snapshot){this.authStatus.textContent='ยังไม่มีข้อมูลฟาร์มบนบัญชีนี้';return;}this.restore(snapshot);this.authStatus.textContent='โหลดฟาร์มจาก Supabase แล้ว';}));
    document.querySelector('#friend-request')!.addEventListener('click',()=>void run(async()=>{const input=document.querySelector<HTMLInputElement>('#friend-username')!;await this.repository.requestFriend(input.value);this.authStatus.textContent='ส่งคำขอเป็นเพื่อนแล้ว';}));
    document.querySelector('#friend-refresh')!.addEventListener('click',()=>void run(async()=>{await this.refreshFriends();}));
    document.querySelector<HTMLFormElement>('#password-change-form')!.addEventListener('submit',event=>{event.preventDefault();void run(async()=>{const current=document.querySelector<HTMLInputElement>('#current-password')!,next=document.querySelector<HTMLInputElement>('#new-password')!,confirm=document.querySelector<HTMLInputElement>('#confirm-password')!;if(next.value!==confirm.value)throw new Error('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน');await this.repository.changePassword(current.value,next.value);current.value='';next.value='';confirm.value='';this.authStatus.textContent='เปลี่ยนรหัสผ่านเรียบร้อยแล้ว';});});
    if(!supabase){this.authStatus.textContent='ยังไม่ได้ตั้งค่า Supabase';return;}
    void supabase.auth.getSession().then(({data})=>{this.authStatus.textContent=data.session?'เข้าสู่ระบบแล้ว':'เข้าสู่ระบบเพื่อใช้ Cloud Save';});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{this.authStatus.textContent=session?'เข้าสู่ระบบแล้ว':'ออกจากระบบแล้ว';});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>subscription.unsubscribe());
  }
  private bindAccountModal():void{
    const modal=document.querySelector<HTMLElement>('#account-modal')!;
    document.querySelector<HTMLButtonElement>('#account-close')!.onclick=()=>{modal.hidden=true;};
    modal.addEventListener('click',event=>{if(event.target===modal)modal.hidden=true;});
    this.input.keyboard?.on('keydown-ESC',()=>{if(!modal.hidden)modal.hidden=true;});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>modal.hidden=true);
  }
  private bindRealtime():void{
    if(!supabase)return;
    const applyCatalog=()=>void Promise.all([this.repository.cropCatalog(),this.repository.cropLevelCatalog(),this.repository.hoePrices(),this.repository.animalSettings()]).then(([catalog,levelCatalog,hoePrices,animalSettings])=>{this.farm.catalog=catalog;this.farm.levelCatalog=levelCatalog;this.hoePrices=hoePrices;this.management.animalSettings=animalSettings;this.animalPrices={chicken:animalSettings.chicken.price,pig:animalSettings.pig.price,cow:animalSettings.cow.price};this.refreshHud();for(const plot of this.farm.plots.values())if(plot.plantedAt!==null)this.drawPlot(plot.col,plot.row);if(this.activePanel==='shop')this.openPanel('shop');if(this.activePanel==='market')this.openPanel('market');if(this.activePanel==='factory')this.openPanel('factory');}).catch(error=>console.error('Could not apply live game settings.',error));
    applyCatalog();
    this.catalogChannel=supabase.channel('softfarm-crop-settings').on('postgres_changes',{event:'*',schema:'public',table:'crop_settings'},applyCatalog).on('postgres_changes',{event:'*',schema:'public',table:'crop_level_settings'},applyCatalog).on('postgres_changes',{event:'*',schema:'public',table:'hoe_settings'},applyCatalog).on('postgres_changes',{event:'*',schema:'public',table:'animal_settings'},applyCatalog).subscribe();
    void supabase.auth.getUser().then(({data})=>{
      if(!data.user||!supabase)return;const ownerId=data.user.id;
      this.farmChannel=supabase.channel(`softfarm-${ownerId}`).on('postgres_changes',{event:'UPDATE',schema:'public',table:'farms',filter:`owner_id=eq.${ownerId}`},payload=>{
        if(this.coopGuest)return;
        const snapshot=(payload.new as {snapshot?:FarmSnapshot & {saveSource?:string}}).snapshot;if(!snapshot||snapshot.saveSource===this.saveSource)return;
        if(snapshot.saveSource==='coop'){this.applySharedPlots(snapshot.plots);return;}
        // Remote saves must never move the local player back to an older position.
        try{this.restore({...snapshot,player:{...this.position}});this.authStatus.textContent='ได้รับข้อมูลฟาร์มล่าสุดจากบัญชีแล้ว';}catch(error){console.error('Could not apply live farm snapshot.',error);}
      }).subscribe();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{if(this.catalogChannel)void supabase?.removeChannel(this.catalogChannel);if(this.farmChannel)void supabase?.removeChannel(this.farmChannel);if(this.saveTimer!==undefined)window.clearTimeout(this.saveTimer);void this.flushAutoSave();});
  }
  private scheduleAutoSave():void{
    if(!supabase||!this.farmReady||this.coopActBusy)return;
    this.saveDirty=true;
    // Preserve the first pending save deadline during movement so the latest
    // position is written every ~800ms instead of waiting until the player stops.
    if(this.saveTimer!==undefined)return;
    this.saveTimer=window.setTimeout(()=>{this.saveTimer=undefined;void this.flushAutoSave();},800);
  }
  private async flushAutoSave():Promise<void>{
    if(!supabase||!this.farmReady||this.coopActBusy)return;
    if(this.savePromise){await this.savePromise;if(this.saveDirty)await this.flushAutoSave();return;}
    if(!this.saveDirty)return;
    this.saveDirty=false;
    this.savePromise=(async()=>{
      try{await this.repository.save(this.personalSnapshot(),this.saveSource);if(this.authStatus)this.authStatus.textContent='บันทึกอัตโนมัติแล้ว';}
      catch(error){this.saveDirty=true;if(this.authStatus)this.authStatus.textContent=error instanceof Error?`บันทึกอัตโนมัติไม่สำเร็จ · ${error.message}`:'บันทึกอัตโนมัติไม่สำเร็จ';}
    })();
    await this.savePromise;this.savePromise=undefined;
    if(this.saveDirty&&this.saveTimer===undefined)this.saveTimer=window.setTimeout(()=>{this.saveTimer=undefined;void this.flushAutoSave();},1500);
  }
  private isGameMenuOpen():boolean {
    return !document.querySelector<HTMLElement>('#account-modal')!.hidden ||
      !document.querySelector<HTMLElement>('#shop-panel')!.hidden;
  }
  private openAccountPanel():void{const modal=document.querySelector<HTMLElement>('#account-modal')!;modal.hidden=false;document.querySelector<HTMLInputElement>('#friend-username')!.focus();void this.refreshAccountDetails();void this.refreshFriends();}
  private bindCoop():void {
    const blockDuringAction=(event:MouseEvent):void=>{if(this.coopActBusy&&event.target instanceof HTMLElement&&event.target.closest('#shop-panel,#account-modal,#farm-actions,.tools')){event.preventDefault();event.stopImmediatePropagation();}};
    document.addEventListener('click',blockDuringAction,true);
    document.querySelector<HTMLButtonElement>('#coop-return')!.onclick=()=>void this.leaveCoop();
    for(const selector of ['#auth-load','#auth-logout'])document.querySelector(selector)!.addEventListener('click',event=>{if(this.coopGuest){event.stopImmediatePropagation();this.authStatus.textContent='กลับฟาร์มตัวเองก่อน';}},true);
    const run=(fn:()=>Promise<void>)=>void fn().catch(error=>{this.authStatus.textContent=error instanceof Error?error.message:String(error.message??error);});
    document.querySelector<HTMLButtonElement>('#coop-open')!.onclick=()=>run(async()=>{
      if(this.coopGuest)throw new Error('ออกจากฟาร์มเพื่อนก่อน');
      const tools:string[]=[];if(document.querySelector<HTMLInputElement>('#coop-plant')!.checked)tools.push('hoe','seed');
      if(document.querySelector<HTMLInputElement>('#coop-water')!.checked)tools.push('water');
      if(document.querySelector<HTMLInputElement>('#coop-harvest')!.checked)tools.push('harvest');
      await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกฟาร์มไม่สำเร็จ');
      const id=await this.repository.openRoom(tools);await this.connectCoop(id,false);this.authStatus.textContent='เปิดห้องแล้ว · ใช้ทรัพยากรของแต่ละคน';
    });
    document.querySelector<HTMLButtonElement>('#coop-close')!.onclick=()=>run(async()=>{if(this.coopGuest)throw new Error('เฉพาะเจ้าของห้อง');await this.repository.closeRoom();await this.disconnectCoop();this.authStatus.textContent='ปิดห้องแล้ว';});
    document.querySelector<HTMLButtonElement>('#coop-leave')!.onclick=()=>run(()=>this.leaveCoop());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{document.removeEventListener('click',blockDuringAction,true);void this.disconnectCoop();});
  }
  private async joinCoop(id:string,name:string):Promise<void>{
    if(this.coopGuest)throw new Error('ออกจากห้องเดิมก่อน');
    const snapshot=await this.repository.joinRoom(id);
    await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกฟาร์มตนเองไม่สำเร็จ');
    await this.disconnectCoop();this.ownSnapshot=this.snapshot();this.coopGuest=true;
    await this.connectCoop(id,true);this.applyGuestSnapshot(snapshot);
    document.querySelector<HTMLElement>('#account-modal')!.hidden=true;
    document.querySelector<HTMLElement>('#coop-location-name')!.textContent='ฟาร์มของ '+name;
    document.querySelector<HTMLElement>('#coop-location')!.hidden=false;
      this.farm.message='เข้าฟาร์มเพื่อนแล้ว · ใช้ทรัพยากรของคุณ';
  }
  private applyGuestSnapshot(snapshot:FarmSnapshot):void{
    if(!this.ownSnapshot)return;
    this.guestAnimals=snapshot.animals;
    const level=Math.max(1,Math.min(5,Math.trunc(snapshot.houseLevel??1)));
    if(level!==this.guestHouseLevel){this.guestHouseLevel=level;this.drawHouse();}
    this.applySharedPlots(snapshot.plots);
  }
  private personalSnapshot():FarmSnapshot{
    const state=this.snapshot();
    if(this.coopGuest&&this.ownSnapshot)state.plots=this.ownSnapshot.plots;
    return state;
  }
  private applySharedPlots(plots:FarmSnapshot['plots']):void{
    const incoming=new Map(plots.filter(p=>Number.isInteger(p.col)&&Number.isInteger(p.row)&&this.isCropTile(p.col,p.row)).map(p=>[`${p.col},${p.row}`,p]));
    for(const [key,old] of this.farm.plots)if(!incoming.has(key)){this.farm.plots.delete(key);this.drawPlot(old.col,old.row);}
    for(const [key,p] of incoming)if(JSON.stringify(this.farm.plots.get(key))!==JSON.stringify(p)){
      this.farm.plots.set(key,p as NonNullable<ReturnType<typeof this.farm.get>>);this.drawPlot(p.col,p.row);
    }
    this.refreshHud();
  }
  private async connectCoop(id:string,guest:boolean):Promise<void>{
    if(!supabase)throw new Error('Supabase unavailable');
    await this.disconnectCoop();this.coopOwner=id;this.coopGuest=guest;this.coopId=await this.repository.userId();
    this.coopName=(await this.repository.accountInfo()).username;
    const channel=supabase.channel('coop-'+id);this.coopChannel=channel;
    channel.on('broadcast',{event:'position'},({payload})=>{
      if(!payload||payload.id===this.coopId||typeof payload.id!=='string'||!Number.isFinite(payload.x)||!Number.isFinite(payload.y))return;
      let sprite=this.peers.get(payload.id);if(!sprite){sprite=this.add.sprite(payload.x,payload.y,'farmer',0).setOrigin(.5,1).setScale(1.5).setTint(0xb4e8ff);this.peers.set(payload.id,sprite);}
      let label=this.peerLabels.get(payload.id);if(!label){label=this.add.text(0,0,'',{fontSize:'12px',color:'#fff2cb',backgroundColor:'#26392c',padding:{x:4,y:2}}).setOrigin(.5,1);this.peerLabels.set(payload.id,label);}
      label.setText(typeof payload.name==='string'?payload.name.slice(0,20):'ผู้เล่น');
      const previous=this.peerTargets.get(payload.id);
      this.peerTargets.set(payload.id,{x:Phaser.Math.Clamp(payload.x,0,MAP_WIDTH),y:Phaser.Math.Clamp(payload.y,0,MAP_HEIGHT),at:Date.now(),moving:!!previous&&(previous.x!==payload.x||previous.y!==payload.y)});
      if(!previous)sprite.setPosition(payload.x,payload.y);
    }).on('broadcast',{event:'action'},({payload})=>{if(payload?.id===this.coopId)return;const sprite=this.peers.get(payload.id);if(sprite)this.playActionMotion(sprite);if(Number.isInteger(payload.col)&&Number.isInteger(payload.row)&&this.isCropTile(payload.col,payload.row))this.playToolFx(payload.tool,payload.col,payload.row);})
      .on('broadcast',{event:'leave'},({payload})=>{this.peers.get(payload.id)?.destroy();this.peers.delete(payload.id);this.peerLabels.get(payload.id)?.destroy();this.peerLabels.delete(payload.id);this.peerTargets.delete(payload.id);})
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'farms',filter:'owner_id=eq.'+id},({new:row})=>{if(this.coopGuest&&row.snapshot)this.applyGuestSnapshot(row.snapshot as FarmSnapshot);})
      .subscribe();
    if(!guest){
      void supabase.rpc('coop_touch').then(({error})=>{if(error)console.error(error);});
      this.coopHeartbeat=window.setInterval(()=>{void supabase!.rpc('coop_touch');},10000);}
    if(guest)this.coopHeartbeat=window.setInterval(()=>{void (async()=>{const {error}=await supabase!.rpc('coop_join',{target:id});if(error&&this.coopGuest&&/Room closed|Friends only/.test(error.message))await this.leaveCoop();})().catch(console.error);},10000);
  }
  private async disconnectCoop():Promise<void>{
    if(this.coopHeartbeat!==undefined)window.clearInterval(this.coopHeartbeat);this.coopHeartbeat=undefined;
    const previous=this.coopOwner;if(previous&&this.coopGuest)void this.repository.leaveRoom(previous).catch(console.error);
    if(this.coopChannel){const ch=this.coopChannel;void ch.send({type:'broadcast',event:'leave',payload:{id:this.coopId}});this.coopChannel=null;void supabase?.removeChannel(ch);}
    this.coopOwner=null;for(const sprite of this.peers.values())sprite.destroy();this.peers.clear();for(const label of this.peerLabels.values())label.destroy();this.peerLabels.clear();this.peerTargets.clear();
    document.querySelector<HTMLElement>('#coop-location')!.hidden=true;
  }
  private async leaveCoop():Promise<void>{
    if(this.coopActBusy)return;
    const saved=this.personalSnapshot();await this.flushAutoSave();if(this.saveDirty)return;
    await this.disconnectCoop();this.coopGuest=false;this.ownSnapshot=null;this.guestAnimals=[];this.guestHouseLevel=1;this.drawHouse();
    const latest=await this.repository.load().catch(()=>null);
    if(latest)this.restore(latest);else if(saved)this.restore(saved);
    const room=await this.repository.ownRoom().catch(()=>null);if(room)await this.connectCoop(room,false);
    this.authStatus.textContent='ออกจากห้องแล้ว';
  }
  private async refreshAccountDetails():Promise<void>{const host=document.querySelector<HTMLElement>('#account-details')!;host.textContent='กำลังโหลดข้อมูลบัญชี…';try{const account=await this.repository.accountInfo();host.replaceChildren();for(const [label,value] of [['ชื่อผู้ใช้',account.username],['สถานะ',account.isAdmin?'ผู้ดูแลระบบ':'ผู้เล่น'],['รหัสบัญชี',account.userId],['สร้างบัญชี',new Date(account.createdAt).toLocaleString('th-TH')]]){const term=document.createElement('dt'),description=document.createElement('dd');term.textContent=label;description.textContent=value;host.append(term,description);}}catch(error){host.textContent=error instanceof Error?error.message:'โหลดข้อมูลบัญชีไม่สำเร็จ';}}
  private async refreshFriends():Promise<void>{
    const list=document.querySelector<HTMLElement>('#friend-list')!,requests=await this.repository.pendingRequests(),friends=await this.repository.friends();list.replaceChildren();
    for(const request of requests){const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');label.textContent=`คำขอจาก ${request.username} `;button.textContent='รับ';button.onclick=()=>void this.repository.acceptFriend(request.id).then(()=>this.refreshFriends()).catch(error=>{this.authStatus.textContent=error instanceof Error?error.message:'เกิดข้อผิดพลาด';});row.append(label,button);list.append(row);}
    for(const friend of friends){const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');label.textContent=friend.username;button.textContent='Join';button.onclick=()=>void this.joinCoop(friend.id,friend.username).catch(error=>{this.authStatus.textContent=error instanceof Error?error.message:String(error.message??error);});row.append(label,button);list.append(row);}
    if(!requests.length&&!friends.length)list.textContent='ยังไม่มีคำขอหรือเพื่อน';
  }
  private snapshot():FarmSnapshot {return {version:1,houseLevel:this.houseLevel,gold:this.management.gold,level:this.management.level,exp:this.management.exp,seeds:this.farm.seedCount('turnip-lv1'),turnips:this.farm.productCount('turnip'),seedInventory:{...this.farm.inventory.seeds},harvestInventory:{...this.farm.inventory.harvest},selectedSeedId:this.farm.selectedSeedId,selectedFeedKind:this.selectedFeedKind,activeTool:this.farm.activeTool,hoeId:this.farm.hoeId,hoeUses:this.farm.hoeUses,hoeInventory:[...this.farm.hoeInventory],hoeCharges:{...this.farm.hoeCharges},animalZoneUnlocked:this.management.animalZoneUnlocked,animalZonesUnlocked:{...this.management.animalZonesUnlocked},player:{...this.position},animals:this.management.animals.map(a=>({...a})),queue:this.management.queue.map(o=>({...o})),plots:[...this.farm.plots.values()].map(plot=>({...plot}))};}
  private restore(snapshot:FarmSnapshot):void {
    snapshot=normalizeFarmSnapshot(snapshot,tileToWorld(23,8));
    const level=Math.max(1,Math.min(5,Math.trunc(snapshot.houseLevel??1)));if(level!==this.houseLevel){this.houseLevel=level;this.drawHouse();}
    if(snapshot.version!==1||!Number.isFinite(snapshot.gold)||!Number.isFinite(snapshot.level)||!Number.isFinite(snapshot.exp)||!Number.isInteger(snapshot.seeds)||!Number.isInteger(snapshot.turnips)||!Array.isArray(snapshot.plots)||!snapshot.player||!Number.isFinite(snapshot.player.x)||!Number.isFinite(snapshot.player.y)||!Array.isArray(snapshot.animals)||!Array.isArray(snapshot.queue))throw new Error('Farm save data is invalid.');
    this.management.gold=Math.max(0,snapshot.gold);this.management.level=Math.max(1,snapshot.level);this.management.exp=Math.max(0,snapshot.exp);this.management.animalZonesUnlocked={chicken:snapshot.animalZonesUnlocked?.chicken??snapshot.animalZoneUnlocked===true,pig:snapshot.animalZonesUnlocked?.pig??false,cow:snapshot.animalZonesUnlocked?.cow??false};this.management.animals.splice(0,this.management.animals.length,...snapshot.animals.filter(a=>['chicken','pig','cow'].includes(a.kind)&&Number.isFinite(a.id)));this.management.queue.splice(0,this.management.queue.length,...snapshot.queue.filter(o=>['bread','chicken-feed','pig-feed','cow-feed'].includes(o.item)&&Number.isFinite(o.startedAt)&&Number.isFinite(o.durationMs)));this.farm.inventory.seeds={...(snapshot.seedInventory??{'turnip-lv1':Math.max(0,snapshot.seeds)})};const harvest={...(snapshot.harvestInventory??{'turnip':Math.max(0,snapshot.turnips)})};for(const crop of CROPS)for(let level=1;level<=5;level++){const legacyId=`${crop.id}-lv${level}`;if(harvest[legacyId]){harvest[crop.id]=(harvest[crop.id]??0)+Math.max(0,harvest[legacyId]!);delete harvest[legacyId];}}this.farm.inventory.harvest=harvest;if(snapshot.selectedSeedId&&SEEDS.some(seed=>seed.id===snapshot.selectedSeedId))this.farm.selectedSeedId=snapshot.selectedSeedId;if(snapshot.selectedFeedKind&&['chicken','pig','cow'].includes(snapshot.selectedFeedKind))this.selectedFeedKind=snapshot.selectedFeedKind;if(snapshot.activeTool&&['hoe','seed','water','harvest','feed','steal'].includes(snapshot.activeTool))this.farm.activeTool=snapshot.activeTool;
    const hoeId=snapshot.hoeId&&snapshot.hoeId in HOES?snapshot.hoeId:'stone';
    this.farm.hoeId=hoeId;
    this.farm.hoeInventory=[...new Set((snapshot.hoeInventory??[hoeId]).filter(id=>id in HOES))];
    if(!this.farm.hoeInventory.includes(hoeId))this.farm.hoeInventory.push(hoeId);
    this.farm.hoeCharges={stone:0,iron:0,diamond:0};
    for(const id of this.farm.hoeInventory){const saved=snapshot.hoeCharges?.[id],fallback=id===hoeId?snapshot.hoeUses??HOES[id].capacity:HOES[id].capacity;this.farm.hoeCharges[id]=Math.max(0,Math.min(HOES[id].capacity,Number.isFinite(saved)?saved!:fallback));}
    this.farm.hoeUses=this.farm.hoeCharges[hoeId];this.farm.plots.clear();for(const view of this.plotViews.values())view.destroy();this.plotViews.clear();this.plotStages.clear();this.position={x:Phaser.Math.Clamp(snapshot.player.x+this.movementBeforeFarmReady.x,2*TILE_SIZE+12,MAP_WIDTH-2*TILE_SIZE-12),y:Phaser.Math.Clamp(snapshot.player.y+this.movementBeforeFarmReady.y,2*TILE_SIZE+12,MAP_HEIGHT-2*TILE_SIZE-12)};this.movementBeforeFarmReady={x:0,y:0};this.player.setPosition(this.position.x,this.position.y);
    for(const plot of snapshot.plots){if(!Number.isInteger(plot.col)||!Number.isInteger(plot.row)||!this.isCropTile(plot.col,plot.row)||typeof plot.tilled!=='boolean'||(plot.plantedAt!==null&&!Number.isFinite(plot.plantedAt)))continue;const cropId=plot.cropId==='carrot'||plot.cropId==='potato'||plot.cropId==='tomato'||plot.cropId==='pumpkin'?plot.cropId:'turnip';this.farm.plots.set(`${plot.col},${plot.row}`,{...plot,cropId:plot.cropId?cropId:null,cropLevel:plot.plantedAt===null?null:plot.cropLevel??1});this.drawPlot(plot.col,plot.row);}this.refreshHud();
  }

  private selectTool(tool: Tool): void { this.farm.activeTool = tool; this.refreshHud(); this.scheduleAutoSave(); }
  private refreshHud(): void {
    const selected=this.farm.seedVariants().find(seed=>seed.id===this.farm.selectedSeedId)??this.farm.seedVariants()[0]!;
    const seedTotal=Object.values(this.farm.inventory.seeds).reduce((total,count)=>total+count,0),productTotal=Object.values(this.farm.inventory.harvest).reduce((total,count)=>total+count,0);
    document.querySelector<HTMLElement>('#header-level')!.textContent=`Lv.${this.management.level} · 🪙 ${this.management.gold}`;
    const animalTotal=['egg','bacon','milk'].reduce((sum,id)=>sum+this.farm.productCount(id),0);
    document.querySelector<HTMLElement>('#resource-counters')!.innerHTML=`<span class="resource-chip" title="เมล็ดทั้งหมด">🌱 ${seedTotal}</span><span class="resource-chip" title="ผลผลิตพืช">🧺 ${productTotal}</span><span class="resource-chip" title="ผลผลิตสัตว์">🥚 ${animalTotal}</span>`;
    const tools:Tool[]=['hoe','seed','water','harvest','feed',...(this.farm.productCount('crop-thief')>0?['steal' as const]:[])],icons=['⛏️','🌱','💧','🧺','🌾','🧤'],toolLabels=['','','รดน้ำ','เก็บเกี่ยว','ให้อาหาร','ขโมยพืช'];
    this.farmHud.innerHTML = `<div class="tools">${tools.map((tool,i)=>`<div class="tool-slot ${this.openToolDropdown===tool?'open':''}"><button class="tool ${this.farm.activeTool===tool?'active':''}" data-tool="${tool}" aria-haspopup="${tool==='hoe'||tool==='seed'||tool==='feed'}" aria-expanded="${this.openToolDropdown===tool}" aria-label="${tool==='hoe'?`${HOES[this.farm.hoeId].name} ช่อง ${i+1}`:tool==='seed'?`${cropName(selected.cropId)} Lv.${selected.level} ช่อง ${i+1}`:tool==='feed'?`อาหาร${this.selectedFeedKind==='chicken'?'ไก่':this.selectedFeedKind==='pig'?'หมู':'วัว'} ช่อง ${i+1}`:`${toolLabels[i]} ช่อง ${i+1}`}"><span>${icons[i]}</span><small>${tool==='hoe'?HOES[this.farm.hoeId].name:tool==='seed'?`${cropName(selected.cropId)} Lv.${selected.level} ▾`:tool==='feed'?`อาหาร${this.selectedFeedKind==='chicken'?'ไก่':this.selectedFeedKind==='pig'?'หมู':'วัว'} ▾`:toolLabels[i]} <kbd>${i+1}</kbd></small></button>${tool==='hoe'&&this.farm.hoeInventory.length>1?`<div class="tool-dropdown" role="menu" aria-label="เลือกจอบ">${this.farm.hoeInventory.map(id=>`<button type="button" role="menuitem" data-select-hoe="${id}" class="${this.farm.hoeId===id?'selected':''}">${HOES[id].name}<small>เหลือ ${this.farm.hoeCharges[id]} ครั้ง</small></button>`).join('')}</div>`:''}${tool==='seed'&&Object.entries(this.farm.inventory.seeds).some(([,count])=>count>0)?`<div class="tool-dropdown" role="menu" aria-label="เลือกเมล็ดปลูก">${this.farm.seedVariants().filter(seed=>this.farm.seedCount(seed.id)>0).map(seed=>`<button type="button" role="menuitem" data-select-seed="${seed.id}" class="${this.farm.selectedSeedId===seed.id?'selected':''}">${cropName(seed.cropId)} Lv.${seed.level}<small>เหลือ ${this.farm.seedCount(seed.id)} เมล็ด</small></button>`).join('')}</div>`:''}${tool==='feed'?`<div class="tool-dropdown" role="menu" aria-label="เลือกอาหารสัตว์">${(['chicken','pig','cow'] as const).map(kind=>`<button type="button" role="menuitem" data-select-feed="${kind}" class="${this.selectedFeedKind===kind?'selected':''}">อาหาร${kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว'}<small>มี ${this.farm.productCount(`${kind}-feed`)} ถุง</small></button>`).join('')}</div>`:''}</div>`).join('')}</div><div class="farm-info"><span>${this.farm.message==='เลือกจอบ แล้วกด Space บนช่องดิน'?this.management.message:this.farm.message}</span><span id="crop-countdown"></span></div>`;
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(button=>button.onclick=()=>{const tool=button.dataset.tool as Tool;if(tool==='seed'||tool==='hoe'||tool==='feed'){this.farm.activeTool=tool;this.openToolDropdown=this.openToolDropdown===tool?null:tool;this.refreshHud();this.scheduleAutoSave();}else{this.openToolDropdown=null;this.selectTool(tool);}});
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-hoe]').forEach(button=>button.onclick=()=>{const id=button.dataset.selectHoe as 'stone'|'iron'|'diamond';this.farm.equipHoe(id);this.openToolDropdown=null;this.farm.message=`เลือก${HOES[id].name}แล้ว`;this.refreshHud();this.scheduleAutoSave();});
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-seed]').forEach(button=>button.onclick=()=>{this.farm.selectedSeedId=button.dataset.selectSeed!;this.farm.activeTool='seed';this.openToolDropdown=null;this.farm.message=`เลือก ${cropName(this.farm.seedVariants().find(seed=>seed.id===button.dataset.selectSeed)?.cropId??'turnip')} Lv.${this.farm.seedVariants().find(seed=>seed.id===button.dataset.selectSeed)?.level??1} แล้ว`;this.refreshHud();this.scheduleAutoSave();});
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-feed]').forEach(button=>button.onclick=()=>{this.selectedFeedKind=button.dataset.selectFeed as AnimalKind;this.farm.activeTool='feed';this.openToolDropdown=null;this.farm.message=`เลือกอาหาร${this.selectedFeedKind==='chicken'?'ไก่':this.selectedFeedKind==='pig'?'หมู':'วัว'}แล้ว · คลิกสัตว์ในคอก`;this.refreshHud();this.scheduleAutoSave();});
    document.querySelectorAll<HTMLButtonElement>('#farm-actions [data-action]').forEach(button=>button.onclick=()=>{if(!this.farmReady){this.authStatus.textContent='กำลังโหลดฟาร์ม กรุณารอสักครู่';return;}switch(button.dataset.action){case'shop':this.openPanel('shop');return;case'market':this.openPanel('market');return;case'factory':this.openPanel('factory');return;case'inventory':this.openPanel('inventory');return;case'account':this.openAccountPanel();return;case'house':void this.openHousePanel();return;}});
    this.updateCountdown(Date.now());
  }
  private updateCountdown(now:number):void{
    const label=document.querySelector<HTMLElement>('#crop-countdown');if(!label)return;
    const growing=[...this.farm.plots.values()].filter(plot=>plot.plantedAt!==null);
    if(!growing.length){label.textContent='ไม่มีพืชกำลังโต';return;}
    if(growing.some(plot=>plot.wateredAt===null)){label.textContent='มีพืชรดน้ำเพื่อเริ่มเวลา';return;}
    const remaining=Math.min(...growing.map(plot=>Math.max(0,this.farm.seedVariant(plot.cropId!,plot.cropLevel!).growthMs-(now-plot.wateredAt!))));
    label.textContent=remaining===0?'พร้อมเก็บเกี่ยว':`โตใน ${Math.ceil(remaining/1000)} วิ`;
  }
  private itemArt(id:string):string{return `<svg class="item-art" role="img" aria-label="${id}"><use href="/assets/item-art.svg#${id}"></use></svg>`;}
  private async purchaseUpgrade(kind:'house'|'crop-thief'):Promise<void>{
    if(this.coopActBusy)return;
    await this.flushAutoSave();if(this.saveDirty||this.coopActBusy)return;
    this.coopActBusy=true;
    try{
      const state=await this.repository.purchaseUpgrade(kind);
      this.management.gold=state.gold;
      this.farm.inventory.harvest['crop-thief']=state.harvestInventory?.['crop-thief']??0;
      const level=state.houseLevel??1;if(level!==this.houseLevel){this.houseLevel=level;this.drawHouse();}
      this.farm.message=kind==='house'?'อัปเกรดบ้านแล้ว':'ซื้อที่ขโมยพืชแล้ว';
      this.refreshHud();
    }catch(error){this.farm.message=String((error as {message?:string}).message??error);this.refreshHud();}
    finally{this.coopActBusy=false;if(this.saveDirty)this.scheduleAutoSave();}
  }
  private async openHousePanel():Promise<void>{
    const panel=document.querySelector<HTMLElement>('#shop-panel')!,content=document.querySelector<HTMLElement>('#shop-content')!;
    this.activePanel=null;panel.dataset.mode='house';panel.hidden=false;
    document.querySelector<HTMLElement>('#shop-title')!.textContent='บ้านของคุณ';
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{panel.hidden=true;this.activePanel=null;};
    content.textContent='กำลังโหลดราคาบ้าน…';
    try{
      const prices=await this.repository.upgradePrices();if(panel.hidden||panel.dataset.mode!=='house')return;
      const next=this.houseLevel+1;
      content.innerHTML=`<div class="house-levels">${[1,2,3,4,5].map(level=>`<article><span>🏠</span><b>บ้านระดับ ${level}</b><small>${level<=this.houseLevel?'ปลดล็อกแล้ว':'🪙 '+prices['house-'+level]}</small></article>`).join('')}</div><p>เงินของคุณ 🪙 ${this.management.gold}</p>${next<=5?`<button type="button" id="upgrade-house">อัปเกรดระดับ ${next} · 🪙 ${prices['house-'+next]}</button>`:'บ้านระดับสูงสุดแล้ว'}<p id="house-result" role="status"></p>`;
      const button=content.querySelector<HTMLButtonElement>('#upgrade-house');
      if(button)button.onclick=()=>{button.disabled=true;void this.purchaseUpgrade('house').then(()=>this.openHousePanel());};
    }catch(error){content.textContent='โหลดราคาบ้านไม่สำเร็จ';console.error(error);}
  }
  private async addThiefShopCard(panel:HTMLElement,content:HTMLElement):Promise<void>{
    try{
      const prices=await this.repository.upgradePrices();
      if(panel.hidden||panel.dataset.mode!=='shop'||this.shopTab!=='tools'||this.houseLevel<2)return;
      const card=document.createElement('article');card.className='hoe-card';
      card.innerHTML=`<span>🧤</span><b>ที่ขโมยพืช</b><small>ใช้ 1 ชิ้นเพื่อเก็บพืชของคนอื่น</small><button type="button">🪙 ${prices['crop-thief']}</button>`;
      content.querySelector('.hoe-shop-grid')?.append(card);
      const button=card.querySelector('button')!;button.onclick=()=>{button.disabled=true;void this.purchaseUpgrade('crop-thief').then(()=>this.openPanel('shop','tools'));};
    }catch(error){console.error('Upgrade prices unavailable',error);}
  }
  private openPanel(mode:'shop'|'market'|'factory'|'inventory', shopTab:'seeds'|'tools'|'animals'|'factory'=this.shopTab, shopCrop:'turnip'|'carrot'|'potato'|'tomato'|'pumpkin'=this.shopCrop):void{
    this.activePanel=mode;const panel=document.querySelector<HTMLElement>('#shop-panel')!,title=document.querySelector<HTMLElement>('#shop-title')!,content=document.querySelector<HTMLElement>('#shop-content')!;
    this.shopTab=shopTab;panel.dataset.mode=mode;panel.hidden=false;title.textContent=mode==='shop'?'ร้านค้าฟาร์ม':mode==='factory'?'โรงงานผลิตอาหารสัตว์':mode==='inventory'?'กระเป๋าไอเทม':'ตลาดรับซื้อผลผลิต';
    if(mode==='shop'||mode==='factory'||mode==='inventory'){
      const tabs=mode==='shop'?`<nav class="shop-tabs" aria-label="หมวดร้านค้า">${([['seeds','🌱 เมล็ด'],['tools','⛏️ จอบ'],['animals','🐓 สัตว์']] as const).map(([id,label])=>`<button type="button" data-shop-tab="${id}" class="${shopTab===id?'active':''}">${label}</button>`).join('')}</nav>`:'';
      const cropArt:Record<string,string>={turnip:this.itemArt('turnip'),potato:this.itemArt('potato'),carrot:this.itemArt('carrot'),tomato:this.itemArt('tomato'),pumpkin:this.itemArt('pumpkin')};
      const animalNames={chicken:'ไก่',pig:'หมู',cow:'วัว'};
      const animalArt:Record<AnimalKind,string>={chicken:this.itemArt('chicken'),pig:this.itemArt('pig'),cow:this.itemArt('cow')};
      const inventoryListing=()=>{const rows:Array<{icon:string;name:string;count:number;detail:string}>=[];for(const seed of this.farm.seedVariants())if(this.farm.seedCount(seed.id)>0)rows.push({icon:this.itemArt(seed.cropId),name:`เมล็ด${cropName(seed.cropId)} Lv.${seed.level}`,count:this.farm.seedCount(seed.id),detail:'เมล็ดพันธุ์'});for(const crop of CROPS)if(this.farm.productCount(crop.id)>0)rows.push({icon:this.itemArt(crop.id),name:crop.name,count:this.farm.productCount(crop.id),detail:'ผลผลิตพืช'});for(const [id,name,kind] of [['egg','ไข่','chicken'],['bacon','เบคอน','pig'],['milk','นมวัว','cow'],['chicken-feed','อาหารไก่','chicken'],['pig-feed','อาหารหมู','pig'],['cow-feed','อาหารวัว','cow']] as const)if(this.farm.productCount(id)>0)rows.push({icon:this.itemArt(id),name,count:this.farm.productCount(id),detail:'ปศุสัตว์'});if(this.farm.productCount('crop-thief')>0)rows.push({icon:'🧤',name:'ที่ขโมยพืช',count:this.farm.productCount('crop-thief'),detail:'อุปกรณ์'});for(const id of this.farm.hoeInventory)rows.push({icon:this.itemArt(`hoe-${id}`),name:HOES[id].name,count:this.farm.hoeCharges[id],detail:`จำนวนใช้คงเหลือ · สูงสุด ${HOES[id].capacity}`});for(const kind of ['chicken','pig','cow'] as const){const count=this.management.animals.filter(animal=>animal.kind===kind).length;if(count)rows.push({icon:animalArt[kind],name:animalNames[kind],count,detail:'สัตว์ในฟาร์ม'});}return `<h3>ไอเทมที่มี</h3>${rows.length?`<div class="inventory-grid">${rows.map(item=>`<article class="inventory-card"><span>${item.icon}</span><div><b>${item.name}</b><small>${item.detail}</small></div><strong>×${item.count}</strong></article>`).join('')}</div>`:'<p class="empty-market">กระเป๋ายังว่าง<br><small>ซื้อเมล็ดหรือผลิตอาหารสัตว์เพื่อเพิ่มไอเทม</small></p>'}`;};
      const listing=mode==='inventory'?inventoryListing():mode==='factory'?`<p class="shop-lead">นำผลผลิตจากการปลูกมาแปรรูป · พืช 5 ชิ้น → อาหารสัตว์ 1 ถุง</p><div class="factory-list">${(['chicken','pig','cow'] as const).map(kind=>`<article class="hoe-card"><span>${animalArt[kind]}</span><b>อาหาร${animalNames[kind]}</b><small>${({chicken:'🥔 มันฝรั่ง',pig:'🥕 แครอท',cow:'🥬 หัวผักกาด'})[kind]} 5 ชิ้น → 1 ถุง · มี ${this.farm.productCount(`${kind}-feed`)}</small><button type="button" data-make-feed="${kind}">ผลิตอาหาร</button></article>`).join('')}</div>`:shopTab==='seeds'?`<p class="shop-lead">เลือกซื้อเมล็ด · ระดับเมล็ดยังคงให้ผลผลิตเพิ่มขึ้น</p><nav class="crop-tabs">${CROPS.map(crop=>`<button type="button" data-shop-crop="${crop.id}" class="${shopCrop===crop.id?'active':''}">${cropArt[crop.id]} ${crop.name}</button>`).join('')}</nav>${(()=>{const crop=CROPS.find(item=>item.id===shopCrop)??CROPS[0]!;return `<article class="shop-crop"><header><span class="crop-badge">${cropArt[crop.id]}</span><div><b>${crop.name}</b><small>เมล็ด Lv.1–5 · เก็บผลผลิตเป็นชนิดพืชเดียวกัน</small></div></header><div class="seed-levels">${this.farm.seedVariants(crop.id).map(seed=>`<div class="seed-level"><b>Lv.${seed.level}</b><small>⏱ ${Math.ceil(seed.growthMs/1000)} วิ</small><small>ผลผลิต ×${seed.harvestQuantity}</small><small>มี ${this.farm.seedCount(seed.id)}</small><button type="button" data-buy-seed="${seed.id}">ซื้อ<br>🪙${seed.seedPrice}</button></div>`).join('')}</div></article>`;})()}`:shopTab==='tools'?`<div class="hoe-shop-grid">${(['stone','iron','diamond'] as const).map(id=>`<article class="hoe-card"><span>${this.itemArt(`hoe-${id}`)}</span><b>${HOES[id].name}</b><small>พรวน ${HOES[id].capacity} ช่อง</small><button type="button" data-buy-hoe="${id}">🪙${this.hoePrices[id]}</button></article>`).join('')}</div>`:`<div class="animal-zone-list">${(['chicken','pig','cow'] as const).map(kind=>{const unlocked=this.management.animalZonesUnlocked[kind],count=this.management.animals.filter(a=>a.kind===kind).length;return `<article class="animal-zone-card ${unlocked?'unlocked':'locked'}"><header>${animalArt[kind]}<div><b>${ANIMAL_PENS[kind].label}</b><small>${unlocked?'🔓 ปลดล็อกแล้ว':'🔒 ยังล็อก · ปลดล็อกโซนนี้ 50,000 เหรียญ'}</small></div></header><p>${count} ตัว · ผลผลิต ${this.management.animalSettings[kind].productionMinutes} นาที</p>${unlocked?`<button type="button" data-buy-animal="${kind}">ซื้อ${animalNames[kind]} 🪙${this.animalPrices[kind]}</button>`:`<button type="button" data-unlock-zone="${kind}">ปลดล็อกเล้า 🪙50,000</button>`}</article>`;}).join('')}</div>`;
      content.innerHTML=`${tabs}<div class="shop-balance">เงินของคุณ <b>🪙 ${this.management.gold}</b></div>${listing}`;
      content.querySelectorAll<HTMLButtonElement>('[data-shop-tab]').forEach(button=>button.onclick=()=>this.openPanel('shop',button.dataset.shopTab as 'seeds'|'tools'|'animals'));
      content.querySelectorAll<HTMLButtonElement>('[data-shop-crop]').forEach(button=>button.onclick=()=>this.openPanel('shop','seeds',button.dataset.shopCrop as typeof this.shopCrop));
      content.querySelectorAll<HTMLButtonElement>('[data-buy-seed]').forEach(button=>button.onclick=()=>{const seed=this.farm.seedVariants().find(item=>item.id===button.dataset.buySeed)!;this.management.buySeed(this.farm.inventory,seed);this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('shop','seeds',shopCrop);});
      content.querySelectorAll<HTMLButtonElement>('[data-buy-hoe]').forEach(button=>button.onclick=()=>{const id=button.dataset.buyHoe as 'stone'|'iron'|'diamond';this.management.buyHoe(this.farm,id,this.hoePrices[id]);this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('shop','tools',shopCrop);});
      content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(button=>button.onclick=()=>{this.management.unlockAnimalZone(button.dataset.unlockZone as AnimalKind);this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('shop','animals',shopCrop);});
      content.querySelectorAll<HTMLButtonElement>('[data-buy-animal]').forEach(button=>button.onclick=()=>{this.management.buyAnimal(button.dataset.buyAnimal as 'chicken'|'pig'|'cow',this.farm.inventory,Date.now());this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('shop','animals',shopCrop);});
      content.querySelectorAll<HTMLButtonElement>('[data-make-feed]').forEach(button=>button.onclick=()=>{this.management.makeFeed(this.farm.inventory,button.dataset.makeFeed as AnimalKind);this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('factory');});
    }else{
      const available=CROPS.filter(crop=>this.farm.productCount(crop.id)>0);
      const animalProducts=[['egg','ไข่',this.itemArt('egg'),'chicken'],['bacon','เบคอน',this.itemArt('bacon'),'pig'],['milk','นมวัว',this.itemArt('milk'),'cow']] as const;
      content.innerHTML=`<div class="market-note">ผลผลิตพืชแสดงเป็นชนิดธรรมดา · ปริมาณยังรวมผลจาก Lv.เมล็ด</div>${available.length?`<div class="market-list">${available.map(crop=>`<article><span>${({turnip:'🥬',potato:'🥔',carrot:'🥕',tomato:'🍅',pumpkin:'🎃'} as Record<string,string>)[crop.id]}</span><div><b>${crop.name}</b><small>มี ${this.farm.productCount(crop.id)} ชิ้น</small></div><button type="button" data-sell-product="${crop.id}">ขายทั้งหมด</button></article>`).join('')}</div>`:''}<div class="market-list">${animalProducts.map(([id,name,icon,kind])=>`<article><span>${icon}</span><div><b>${name}</b><small>มี ${this.farm.productCount(id)} ชิ้น</small></div><button type="button" data-sell-animal="${id}">ขายทั้งหมด · 🪙${this.management.animalSettings[kind].sellPrice}/ชิ้น</button></article>`).join('')}</div>`;
      content.querySelectorAll<HTMLButtonElement>('[data-sell-product]').forEach(button=>button.onclick=()=>{this.management.sellProducts(this.farm.inventory,button.dataset.sellProduct,this.farm.seedVariants());this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('market');});
      content.querySelectorAll<HTMLButtonElement>('[data-sell-animal]').forEach(button=>button.onclick=()=>{const id=button.dataset.sellAnimal!,qty=this.farm.productCount(id),kind=({egg:'chicken',bacon:'pig',milk:'cow'} as const)[id as 'egg'|'bacon'|'milk'],price=this.management.animalSettings[kind].sellPrice;if(qty){this.farm.inventory.harvest[id]=0;this.management.gold+=qty*price;this.management.message=`ขายผลผลิตสัตว์ ${qty} ชิ้น ได้ ${qty*price} เหรียญ`; }this.refreshHud();this.scheduleAutoSave();this.openPanel('market');});
    }
    if(this.coopGuest){
      const note=document.createElement('p');note.className='shop-lead';note.textContent='ซื้อขายด้วยเงินและกระเป๋าของคุณ';content.prepend(note);
    }
    if(mode==='shop'&&shopTab==='tools'&&this.houseLevel>=2)void this.addThiefShopCard(panel,content);
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{panel.hidden=true;this.activePanel=null;};
  }
  private useTool(pointer?: Phaser.Input.Pointer): void {
    if(!this.farmReady){this.farm.message='กำลังโหลดฟาร์ม กรุณารอสักครู่';this.refreshHud();return;}
    const at = pointer ? this.cameras.main.getWorldPoint(pointer.x,pointer.y) : this.position;
    if(!this.coopGuest&&this.farm.activeTool==='harvest'&&this.interactWithAnimal(at.x,at.y,'harvest',pointer!==undefined))return;
    if(this.coopOwner&&this.farm.activeTool!=='feed'){
      const tile=worldToTile(at.x,at.y),tool=this.farm.activeTool;
      if(!this.isCropTile(tile.x,tile.y)||!['hoe','seed','water','harvest','steal'].includes(tool))return;
      void this.performCoopAction(this.coopOwner,tool,tile.x,tile.y);
      return;
    }
    if(this.farm.activeTool==='steal')return;
    if(this.farm.activeTool==='feed'){if(!this.coopGuest)this.interactWithAnimal(at.x,at.y,'feed',pointer!==undefined);return;}
    const tile = worldToTile(at.x,at.y);
    if(this.farm.activeTool==='seed'&&!this.farm.get(tile.x,tile.y)?.plantedAt&&[...this.farm.plots.values()].filter(plot=>plot.plantedAt!==null).length>=18){this.farm.message='ปลูกได้สูงสุด 18 ช่องต่อฟาร์ม';this.refreshHud();return;}
    if(!this.isCropTile(tile.x,tile.y)){this.farm.message='ใช้เครื่องมือปลูกได้เฉพาะในเขตแปลงผัก';this.refreshHud();return;}
    const before=this.farm.get(tile.x,tile.y),wasUnwatered=before?.plantedAt!==null&&before?.wateredAt===null&&this.farm.activeTool==='water';
    const counts={...this.farm.inventory.harvest};
    this.farm.use(tile.x,tile.y,Date.now());
    this.broadcastAction(this.farm.activeTool,tile.x,tile.y);this.notifyItems(counts);
    if(this.farm.activeTool==='seed'||this.farm.activeTool==='harvest')this.playToolFx(this.farm.activeTool,tile.x,tile.y);
    if(wasUnwatered&&before?.wateredAt!==null)this.playWateringFx(tile.x,tile.y);
    this.drawPlot(tile.x,tile.y); this.refreshHud(); this.updateHoveredCrop(pointer);this.scheduleAutoSave();
  }

  private async performCoopAction(target:string,tool:Tool,col:number,row:number):Promise<void>{
    if(this.coopActBusy)return;
    await this.flushAutoSave();
    if(this.saveDirty||this.coopActBusy||this.coopOwner!==target)return;
    this.coopActBusy=true;
    const before={...this.farm.inventory.harvest};
    this.playActionMotion(this.player);this.playToolFx(tool,col,row);
    try{
      const {actor,plots}=await this.repository.act(target,tool,col,row,this.farm.selectedSeedId,this.farm.hoeId);
      if(this.coopOwner!==target)return;
      if(actor.seedInventory)this.farm.inventory.seeds={...actor.seedInventory};
      if(actor.harvestInventory)this.farm.inventory.harvest={...actor.harvestInventory};
      if(tool==='steal'&&this.farm.productCount('crop-thief')<1){this.farm.activeTool='harvest';this.scheduleAutoSave();}
      if(actor.hoeCharges){this.farm.hoeCharges={stone:actor.hoeCharges.stone??0,iron:actor.hoeCharges.iron??0,diamond:actor.hoeCharges.diamond??0};this.farm.hoeUses=this.farm.hoeCharges[this.farm.hoeId];}
      this.applySharedPlots(plots);this.notifyItems(before);
      if(this.coopChannel)void this.coopChannel.send({type:'broadcast',event:'action',payload:{id:this.coopId,tool,col,row}});
      this.farm.message='ทำรายการแล้ว';this.refreshHud();
    }catch(error){this.farm.message=error instanceof Error?error.message:String((error as {message?:string}).message??error);this.refreshHud();}
    finally{this.coopActBusy=false;if(this.saveDirty)this.scheduleAutoSave();}
  }

  private broadcastAction(tool:Tool,col:number,row:number):void{
    this.playActionMotion(this.player);
    if(this.coopChannel)void this.coopChannel.send({type:'broadcast',event:'action',payload:{id:this.coopId,tool,col,row}});
  }
  private playActionMotion(sprite:Phaser.GameObjects.Sprite):void {
    this.tweens.killTweensOf(sprite);sprite.setAlpha(1).setRotation(0);
    this.tweens.add({targets:sprite,rotation:0.10,duration:120,yoyo:true,onComplete:()=>sprite.setRotation(0)});
  }
  private playToolFx(tool:Tool,col:number,row:number):void {
    if(tool==='water'){this.playWateringFx(col,row);return;}
    if(tool!=='seed'&&tool!=='harvest'&&tool!=='steal')return;
    const p=tileToWorld(col,row),fx=this.add.text(p.x,p.y-8,tool==='seed'?'🌱':'✨',{fontSize:'18px'}).setOrigin(.5).setDepth(p.y+30);
    this.tweens.add({targets:fx,y:p.y-30,alpha:0,duration:500,onComplete:()=>fx.destroy()});
  }
  private notifyItems(before:Record<string,number>):void{
    const host=document.querySelector<HTMLElement>('#item-notices')!;
    const names:Record<string,string>={...Object.fromEntries(CROPS.map(c=>[c.id,c.name])),egg:'ไข่',bacon:'เบคอน',milk:'นมวัว'};
    for(const [id,count] of Object.entries(this.farm.inventory.harvest)){const delta=count-(before[id]??0);if(delta<=0)continue;
      const toast=document.createElement('div');toast.textContent='+'+delta+' '+(names[id]??id);host.append(toast);window.setTimeout(()=>toast.remove(),2200);}
  }

  private interactWithAnimal(x:number,y:number,action:'feed'|'harvest',clicked:boolean):boolean {
    if(this.coopGuest)return false;
    const range=clicked?54:78;let target:{id:number;distance:number}|undefined;
    for(const [id,view] of this.animalViews){const distance=Phaser.Math.Distance.Between(x,y,view.x,view.y);if(distance<=range&&(!target||distance<target.distance))target={id,distance};}
    if(!target){if(action==='feed'){this.farm.message='เดินเข้าใกล้สัตว์ในคอกแล้วคลิกเพื่อให้อาหาร';this.refreshHud();}return action==='feed';}
    const counts={...this.farm.inventory.harvest};
    const success=action==='feed'?this.management.feedAnimal(this.farm.inventory,target.id,this.selectedFeedKind):this.management.collectAnimal(target.id,Date.now(),this.farm.inventory);
    if(success){
      const view=this.animalViews.get(target.id);
      if(view){this.tweens.add({targets:view,scaleX:1.1,scaleY:.9,duration:130,yoyo:true,onComplete:()=>view.setScale(1)});
        const fx=this.add.text(view.x,view.y-18,action==='feed'?'🌾':'✨',{fontSize:'18px'}).setOrigin(.5).setDepth(view.y+40);
        this.tweens.add({targets:fx,y:view.y-42,alpha:0,scale:1.2,duration:700,ease:'Sine.Out',onComplete:()=>fx.destroy()});}
    }
    this.notifyItems(counts);this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();return true;
  }

  private updateHoveredCrop(pointer: Phaser.Input.Pointer | undefined): void {
    const tooltip=document.querySelector<HTMLElement>('#crop-tooltip');if(!tooltip)return;
    if(!pointer){if(this.hoveredAnimal!==null){this.renderAnimalTooltip(tooltip,Date.now());return;}this.renderCropTooltip(Date.now());return;}
    const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y),tile=worldToTile(world.x,world.y),plot=this.farm.get(tile.x,tile.y);
    this.hoveredAnimal=null;
    for(const [id,view] of this.animalViews){if(Phaser.Math.Distance.Between(world.x,world.y,view.x,view.y)<27){this.hoveredAnimal=id;break;}}
    if(this.hoveredAnimal!==null){this.hoveredPlot=null;const rect=this.game.canvas.getBoundingClientRect();tooltip.hidden=false;tooltip.style.left=`${Math.min(rect.left+pointer.x+16,window.innerWidth-200)}px`;tooltip.style.top=`${Math.min(rect.top+pointer.y+16,window.innerHeight-85)}px`;this.renderAnimalTooltip(tooltip,Date.now());return;}
    this.hoveredPlot=plot?.plantedAt!==null&&plot?.plantedAt!==undefined?{col:tile.x,row:tile.y}:null;
    if(!this.hoveredPlot){tooltip.hidden=true;return;}
    const rect=this.game.canvas.getBoundingClientRect(),x=rect.left+pointer.x+16,y=rect.top+pointer.y+16;
    tooltip.hidden=false;tooltip.style.left=`${Math.min(x,window.innerWidth-tooltip.offsetWidth-10)}px`;tooltip.style.top=`${Math.min(y,window.innerHeight-tooltip.offsetHeight-10)}px`;
    this.renderCropTooltip(Date.now());
  }

  private renderAnimalTooltip(tooltip:HTMLElement,now:number):void {
    const animal=(this.coopGuest?this.guestAnimals:this.management.animals).find(item=>item.id===this.hoveredAnimal);
    if(!animal){this.hoveredAnimal=null;tooltip.hidden=true;return;}
    const name=animal.kind==='chicken'?'ไก่':animal.kind==='pig'?'หมู':'วัว';
    const remaining=animal.fedAt===null?0:Math.max(0,this.management.animalSettings[animal.kind].productionMinutes*60000-(now-animal.fedAt));
    tooltip.innerHTML=`<b>${name}</b><span>${animal.fedAt===null?'รออาหาร':remaining?'ผลิตใน '+this.formatDuration(remaining):'พร้อมเก็บผลผลิต'}</span>`;
  }

  private renderCropTooltip(now:number):void {
    if(!this.hoveredPlot)return;
    const tooltip=document.querySelector<HTMLElement>('#crop-tooltip'),plot=this.farm.get(this.hoveredPlot.col,this.hoveredPlot.row);if(!tooltip||!plot?.cropId||!plot.cropLevel||plot.plantedAt===null){if(tooltip)tooltip.hidden=true;this.hoveredPlot=null;return;}
    const seed=this.farm.seedVariant(plot.cropId,plot.cropLevel),stage=this.farm.stage(plot,now);let progress='ยังไม่รดน้ำ';
    if(plot.wateredAt!==null){const remaining=Math.max(0,seed.growthMs-(now-plot.wateredAt));progress=remaining===0?'พร้อมเก็บเกี่ยว':`โตใน ${this.formatDuration(remaining)}`;}
    tooltip.innerHTML=`<b>🌱 ${cropName(plot.cropId)} · Lv.${plot.cropLevel}</b><span>${stage==='ready'?'พร้อมเก็บเกี่ยว':`กำลังเติบโต · ${progress}`}</span>`;
  }

  private formatDuration(ms:number):string {const total=Math.ceil(ms/1000),minutes=Math.floor(total/60),seconds=total%60;return minutes?`${minutes}:${String(seconds).padStart(2,'0')}`:`${seconds} วิ`;}

  private playWateringFx(col:number,row:number):void {
    const p=tileToWorld(col,row),depth=p.y+8,ring=this.add.graphics().lineStyle(2,0x9ee9ff,.95).strokeCircle(0,0,6).setPosition(p.x,p.y+3).setDepth(depth);
    this.tweens.add({targets:ring,scale:3.4,alpha:0,duration:520,ease:'Cubic.Out',onComplete:()=>ring.destroy()});
    const drop=this.add.text(p.x,p.y-3,'💧',{fontSize:'15px'}).setOrigin(.5).setDepth(depth+1);
    this.tweens.add({targets:drop,y:p.y-24,alpha:0,duration:680,ease:'Sine.Out',onComplete:()=>drop.destroy()});
    for(let i=0;i<5;i++){const angle=(Math.PI*2*i)/5,radius=7+((i%2)*3),splash=this.add.circle(p.x,p.y,2.5,0x8bdfff,.95).setDepth(depth+1);this.tweens.add({targets:splash,x:p.x+Math.cos(angle)*radius,y:p.y+Math.sin(angle)*radius-3,alpha:0,scale:.4,duration:380,ease:'Quad.Out',delay:i*18,onComplete:()=>splash.destroy()});}
  }

  private isCropTile(col:number,row:number):boolean {
    return col>=4&&col<=16&&row>=10&&row<=20&&col!==10&&row!==13&&row!==17;
  }
  private drawPlot(col:number,row:number):void {
    const key=`${col},${row}`,plot=this.farm.get(col,row);this.plotViews.get(key)?.destroy();this.plotViews.delete(key);this.plotStages.delete(key);if(!plot)return;
    const p=tileToWorld(col,row),container=this.add.container(p.x,p.y).setDepth(p.y+1),soil=this.add.graphics();
    soil.fillStyle(0x77513a).fillRect(-14,-14,28,28).lineStyle(2,0xb88752).strokeRect(-14,-14,28,28);
    for(let i=0;i<5;i++)soil.fillStyle(i%2?0x5f402f:0x93613e).fillRect(-11+i*5,-10+(i%2)*5,3,2);
    container.add(soil);
    if(plot.plantedAt!==null){const plant=this.add.graphics();this.drawPlantModel(plant,plot.cropId??'turnip',this.farm.stage(plot,Date.now()));container.add(plant);}
    this.plotViews.set(key,container);this.plotStages.set(key,plot.plantedAt===null?null:this.farm.stage(plot,Date.now()));
  }
  private drawPlantModel(g:Phaser.GameObjects.Graphics,crop:string,stage:CropStage|null):void{
    const size=stage==='ready'?1:stage==='growing'?.8:stage==='sprout'?.55:.25;
    const h=Math.round(15*size);
    g.fillStyle(0x315d35).fillRect(-2,1-h,4,h+5);
    if(crop==='carrot'){
      g.fillStyle(0x4e9d48).fillRect(-8,-h+2,6,4).fillRect(2,-h-3,5,5);
      if(stage==='ready')g.fillStyle(0xe68a32).fillTriangle(-5,0,6,0,0,8);
    }else if(crop==='potato'){
      g.fillStyle(0x478d45).fillEllipse(-6,-h/2,9,5).fillEllipse(5,-h,9,6);
      if(stage==='ready')g.fillStyle(0xc99a52).fillEllipse(-5,4,8,5).fillEllipse(5,5,7,5);
    }else if(crop==='tomato'){
      g.fillStyle(0x41954b).fillRect(-8,-h,6,4).fillRect(2,-h+3,7,4);
      if(stage==='growing'||stage==='ready')g.fillStyle(stage==='ready'?0xd94c35:0x83b83e).fillCircle(-6,-3,4).fillCircle(6,-7,4);
    }else if(crop==='pumpkin'){
      g.fillStyle(0x438c41).fillRect(-10,-h+4,9,6).fillRect(2,-h,8,6);
      if(stage==='ready')g.fillStyle(0xe89427).fillEllipse(0,2,15,10).fillStyle(0xb96823).fillRect(-1,-2,2,8);
    }else{
      g.fillStyle(0x5ba34d).fillEllipse(-5,-h+2,8,5).fillEllipse(5,-h,8,5);
      if(stage==='ready')g.fillStyle(0xf0dfbb).fillEllipse(0,3,11,8).fillStyle(0xb98bb9).fillRect(-4,-1,8,3);
    }
    g.fillStyle(0x9ac95b).fillRect(-4,-h,3,2);
  }
  private drawGround():void{
    const g=this.add.graphics();
    const hash=(x:number,y:number,n:number)=>Math.abs(Math.sin(x*127.1+y*311.7+n*74.7)*43758.5453)%1;
    const path=(x:number,y:number)=>(y>=7&&y<=8&&x>=2&&x<=MAP_COLUMNS-3)||(x>=23&&x<=24&&y>=8&&y<=30)||(x>=18&&x<=19&&y>=9&&y<=22)||(x>=28&&x<=29&&y>=9&&y<=22)||(y>=MAP_ROWS-3&&y<=MAP_ROWS-2&&x>=2&&x<=MAP_COLUMNS-3)||((y===13||y===17)&&x>=4&&x<=16)||(x===10&&y>=10&&y<=20);
    const pasture=(x:number,y:number)=>x>=46&&x<=61&&[ANIMAL_PENS.chicken,ANIMAL_PENS.pig,ANIMAL_PENS.cow].some(zone=>y>=zone.top&&y<=zone.bottom);
    for(let row=0;row<MAP_ROWS;row++)for(let col=0;col<MAP_COLUMNS;col++){
      const x=col*TILE_SIZE,y=row*TILE_SIZE,n=hash(col,row,1),isPath=path(col,row),isBed=this.isCropTile(col,row),isPasture=pasture(col,row);
      let color=isPasture?(n<.5?0x72a94b:0x79b14e):(n<.28?0x78b64d:n<.62?0x7db951:n<.83?0x81bc54:0x85bf57);
      if(isPasture&&col>=46&&col<=61){const zone=y<=ANIMAL_PENS.chicken.bottom?0:y<=ANIMAL_PENS.pig.bottom?1:2;color=zone===0?(n<.5?0x91bd67:0x9ac56d):zone===1?(n<.5?0xa1b967:0xa9c56c):(n<.5?0x72ad69:0x7bb875);}
      if(isPath)color=n<.5?0xc79859:0xd2a666;
      if(isBed)color=n<.5?0x87573a:0x95613f;
      g.fillStyle(color).fillRect(x,y,TILE_SIZE,TILE_SIZE);
      if(isPath){for(let i=0;i<8;i++){const px=x+2+Math.floor(hash(col,row,i+3)*27),py=y+2+Math.floor(hash(col,row,i+15)*27);g.fillStyle(i%3?0xb7824b:0xe4c180).fillRect(px,py,2,2);}}
      else if(isBed){g.fillStyle(0x5d3d2d).fillRect(x+3,y+7,26,2).fillRect(x+3,y+17,26,2).fillRect(x+3,y+27,26,2);}
      else{for(let i=0;i<5;i++){const px=x+2+Math.floor(hash(col,row,i+4)*28),py=y+2+Math.floor(hash(col,row,i+20)*28);g.fillStyle(i%2?0x9bd568:0x5c9c43).fillRect(px,py,i%3===0?3:2,2);}if(n>.87){g.fillStyle(0xf4df79).fillRect(x+8,y+18,3,3).fillStyle(0xfff1d4).fillRect(x+12,y+16,2,2);}}
    }
    g.fillStyle(0x203b29,.52).fillRect(0,0,MAP_WIDTH,2*TILE_SIZE).fillRect(0,(MAP_ROWS-2)*TILE_SIZE,MAP_WIDTH,2*TILE_SIZE).fillRect(0,0,2*TILE_SIZE,MAP_HEIGHT).fillRect((MAP_COLUMNS-2)*TILE_SIZE,0,2*TILE_SIZE,MAP_HEIGHT);
    // The ground is static. Bake its thousands of tile and grass draw calls
    // into one texture so Phaser renders a single image instead of replaying
    // the full Graphics command buffer on every frame.
    g.generateTexture('farm-ground',MAP_WIDTH,MAP_HEIGHT);
    g.destroy();
    this.add.image(0,0,'farm-ground').setOrigin(0).setDepth(-1);
  }

  private drawDecor():void{
    this.drawPond();
    for(let col=3;col<MAP_COLUMNS-3;col+=2){this.bush(col*TILE_SIZE+16,3*TILE_SIZE+19);if(col<46)this.bush(col*TILE_SIZE+16,(MAP_ROWS-5)*TILE_SIZE+18);}
    for(let row=5;row<MAP_ROWS-5;row+=3){this.bush(3*TILE_SIZE+17,row*TILE_SIZE+18);if(row<6||row>40)this.bush((MAP_COLUMNS-4)*TILE_SIZE+17,row*TILE_SIZE+18);}
    const forest:[number,number][]=[[2,3],[5,2],[9,2],[14,3],[18,2],[29,2],[34,3],[40,2],[45,4],[53,3],[58,3],[2,8],[2,13],[2,18],[2,24],[4,29],[9,30],[16,30],[30,30],[38,30],[45,27],[45,21],[45,15],[45,9],[2,33],[7,35],[13,32],[22,35],[31,37],[39,34],[44,34],[5,39],[16,39],[27,33],[38,39],[44,39],[17,5],[31,5],[6,25],[17,25],[31,25],[40,25]];
    for(const [col,row] of forest){const p=tileToWorld(col,row);this.tree(p.x,p.y);this.blockers.push({x:p.x-12,y:p.y-6,width:24,height:26});}
    for(const [col,row] of [[36,5],[39,5],[42,5],[36,6],[41,6],[8,34],[34,36]]){const p=tileToWorld(col,row);this.tree(p.x,p.y,true);this.blockers.push({x:p.x-12,y:p.y-6,width:24,height:26});}
    for(let col=66;col<=76;col+=5)for(let row=12;row<=38;row+=7){const p=tileToWorld(col+(row%2),row);this.tree(p.x,p.y,(col+row)%3===0);this.blockers.push({x:p.x-12,y:p.y-6,width:24,height:26});}
    this.drawGardenFence();this.drawAnimalPen();
    for(const [col,row] of [[6,6],[8,6],[13,6],[34,6],[36,6],[42,6],[20,24],[23,25],[5,26],[17,26]]){const p=tileToWorld(col,row);this.flower(p.x,p.y);}
  }
  private tree(x:number,y:number,fruit=false):void{
    const variant=Math.abs(Math.sin(x*0.013+y*0.027)*9283.17)%1,scale=0.78+variant*.48;
    const c=this.add.container(x,y).setDepth(y+18).setScale(scale,scale*(variant>.72?1.12:.96)),g=this.add.graphics();
    const shadow=0x253c2a,trunk=variant>.66?0x815036:0x70432e,canopy=variant<.34?0x285c3b:variant<.68?0x204a35:0x315b35,inner=variant<.34?0x397c46:variant<.68?0x337741:0x477d3d;
    g.fillStyle(shadow,.35).fillEllipse(0,10,62,22);g.fillStyle(trunk).fillRect(-6,-2,12,24).fillStyle(0xa56d3d).fillRect(-2,-4,4,22);
    const silhouette=[{x:-16,y:-51},{x:15,y:-51},{x:15,y:-46},{x:23,y:-46},{x:23,y:-40},{x:29,y:-40},{x:29,y:-31},{x:33,y:-31},{x:33,y:-16},{x:26,y:-16},{x:26,y:-9},{x:18,y:-9},{x:18,y:-4},{x:-19,y:-4},{x:-19,y:-9},{x:-27,y:-9},{x:-27,y:-16},{x:-33,y:-16},{x:-33,y:-31},{x:-29,y:-31},{x:-29,y:-40},{x:-23,y:-40},{x:-23,y:-46},{x:-16,y:-46}];
    g.fillStyle(canopy).fillPoints(silhouette,true);
    const innerShape=silhouette.map(point=>({x:point.x*.82,y:-5+(point.y+5)*.82}));g.fillStyle(inner).fillPoints(innerShape,true);
    g.fillStyle(variant<.5?0x4b9649:0x588f43).fillRect(-17,-36,12,7).fillRect(4,-43,13,7).fillRect(11,-24,12,6).fillRect(-20,-19,11,7).fillRect(-5,-28,12,8).fillRect(-6,-46,7,4);
    g.fillStyle(0x84c653).fillRect(-14,-34,5,3).fillRect(7,-41,5,3).fillRect(14,-22,4,3).fillRect(-17,-17,4,3).fillRect(-2,-26,5,3);
    if(fruit)g.fillStyle(0xd84c3e).fillRect(-19,-21,6,6).fillRect(13,-35,6,6).fillRect(1,-13,6,6).fillStyle(0xf6d36a).fillRect(-17,-20,2,2).fillRect(15,-34,2,2).fillRect(3,-12,2,2);
    c.add(g);
  }
  private bush(x:number,y:number):void{
    const c=this.add.container(x,y).setDepth(y+10),g=this.add.graphics();
    g.fillStyle(0x263f2b,.34).fillEllipse(0,7,52,14);
    g.fillStyle(0x28613b).fillRect(-14,-17,28,5).fillRect(-21,-12,42,6).fillRect(-25,-6,50,9).fillRect(-19,3,38,5);
    g.fillStyle(0x367943).fillRect(-11,-15,22,5).fillRect(-18,-10,36,6).fillRect(-21,-4,42,8).fillRect(-15,4,30,3);
    g.fillStyle(0x519648).fillRect(-15,-7,11,6).fillRect(3,-12,12,7).fillRect(-3,0,13,5);
    g.fillStyle(0x8bc957).fillRect(-11,-6,4,3).fillRect(6,-10,4,3).fillRect(1,1,3,2);
    c.add(g);
  }
  private drawHouse():void{
    this.houseView?.destroy();
    if(this.houseBlocker){const i=this.blockers.indexOf(this.houseBlocker);if(i>=0)this.blockers.splice(i,1);}
    const level=this.coopGuest?this.guestHouseLevel:this.houseLevel;
    const width=3+level*2,col=24-Math.floor(width/2);
    this.houseView=this.building(col,3,width,4,0xb9573d,0xe3c486,false);
    const details=this.add.graphics();
    if(level>=2)for(const x of [12,width*TILE_SIZE-19])details.fillStyle(0x70432e).fillRect(x,43,7,77).fillStyle(0xd7a561).fillRect(x+2,44,3,72);
    if(level>=3)for(let x=20;x<width*TILE_SIZE-20;x+=28)details.fillStyle(0x70503c).fillRect(x,105,19,8).fillStyle(0x6caa4b).fillRect(x+2,101,15,5).fillStyle(0xf2a766).fillRect(x+5,100,3,3);
    if(level>=4)details.fillStyle(0x674331).fillRect(width*TILE_SIZE-28,-14,18,27).fillStyle(0xb27853).fillRect(width*TILE_SIZE-26,-12,14,22);
    if(level>=5)for(const x of [30,width*TILE_SIZE-45])details.fillStyle(0x70432e).fillRect(x,3,15,21).fillStyle(0x8dc1bd).fillRect(x+3,6,9,12).fillStyle(0xe5bd75).fillRect(x+6,6,2,12);
    this.houseView.add(details);
    this.houseBlocker={x:col*TILE_SIZE,y:3*TILE_SIZE+12,width:width*TILE_SIZE,height:3*TILE_SIZE+20};
    this.blockers.push(this.houseBlocker);
  }
  private building(col:number,row:number,w:number,h:number,roof:number,wall:number,barn:boolean):Phaser.GameObjects.Container{
    const c=this.add.container(col*TILE_SIZE,row*TILE_SIZE).setDepth((row+h)*TILE_SIZE),g=this.add.graphics();
    g.fillStyle(0x213b2b,.35).fillRect(5,h*TILE_SIZE-3,w*TILE_SIZE,h===4?13:11).fillStyle(0x5b392c).fillRect(8,22,w*TILE_SIZE-16,h*TILE_SIZE-28).fillStyle(wall).fillRect(13,27,w*TILE_SIZE-26,h*TILE_SIZE-35);
    g.fillStyle(0x472d29).fillRect(0,0,w*TILE_SIZE,45).fillStyle(roof).fillRect(3,2,w*TILE_SIZE-6,38);
    for(let ry=0;ry<4;ry++)for(let rx=0;rx<w*2;rx++){const sx=6+rx*14-(ry%2)*7,sy=5+ry*9;g.fillStyle((rx+ry)%3===0?0x7f4435:(rx+ry)%2?0x9d4d39:0xb65b40).fillRect(sx,sy,11,6).fillStyle(0xd17a4d).fillRect(sx+1,sy,5,2);}
    g.fillStyle(0x52372e).fillRect(w*TILE_SIZE/2-9,h*TILE_SIZE-35,18,33).fillStyle(0x79523a).fillRect(w*TILE_SIZE/2-6,h*TILE_SIZE-31,12,29);
    for(const wx of [25,w*TILE_SIZE-40])g.fillStyle(0x543b30).fillRect(wx,46,19,19).fillStyle(0x65a9ad).fillRect(wx+3,49,13,13).fillStyle(0xb6d987).fillRect(wx+4,50,4,4).fillStyle(0x694b37).fillRect(wx+8,49,2,13).fillRect(wx+3,55,13,2);
    g.fillStyle(0xe3c17b).fillRect(5,h*TILE_SIZE-8,w*TILE_SIZE-10,5).fillStyle(0xf0d698).fillRect(10,h*TILE_SIZE-8,w*TILE_SIZE-20,2);
    if(!barn){g.fillStyle(0x594034).fillRect(w*TILE_SIZE-51,-8,19,25).fillStyle(0xa56146).fillRect(w*TILE_SIZE-48,-5,13,19).fillStyle(0x5e3a30).fillRect(w*TILE_SIZE/2-16,h*TILE_SIZE-3,32,9).fillStyle(0xe4c88a).fillRect(w*TILE_SIZE/2-20,h*TILE_SIZE+4,40,5);g.fillStyle(0x743e32).fillRect(w*TILE_SIZE/2-2,h*TILE_SIZE-29,4,4);}
    if(barn){g.fillStyle(0x412d28).fillRect(w*TILE_SIZE/2-27,46,54,38).fillStyle(0xc78b52).fillRect(w*TILE_SIZE/2-23,49,46,32).lineStyle(3,0x6a3b2d).lineBetween(w*TILE_SIZE/2-21,51,w*TILE_SIZE/2+21,79).lineBetween(w*TILE_SIZE/2+21,51,w*TILE_SIZE/2-21,79);}c.add(g);return c;
  }
  private drawFence(x1:number,y1:number,x2:number,y2:number):void{
    const dx=Math.sign(x2-x1),dy=Math.sign(y2-y1),steps=Math.max(Math.abs(x2-x1),Math.abs(y2-y1));
    for(let i=0;i<=steps;i++){
      const x=(x1+i*dx)*TILE_SIZE,y=(y1+i*dy)*TILE_SIZE;
      const g=this.add.graphics().setDepth(y+16);
      if(dx!==0){g.fillStyle(0x69432e).fillRect(x+3,y+3,6,27).fillStyle(0xd0a061).fillRect(x+2,y+4,4,24).fillStyle(0x9c673e).fillRect(x,y+7,32,5).fillRect(x,y+20,32,5).fillStyle(0xe1b675).fillRect(x+8,y+7,19,2);}
      else{g.fillStyle(0x69432e).fillRect(x+3,y+3,26,6).fillStyle(0xd0a061).fillRect(x+4,y+2,24,4).fillStyle(0x9c673e).fillRect(x+7,y,5,32).fillRect(x+20,y,5,32).fillStyle(0xe1b675).fillRect(x+7,y+8,2,18);}
    }
  }
  private drawGardenFence():void{
    this.drawFence(3,9,17,9);this.drawFence(3,21,17,21);
    this.drawFence(3,9,3,21);this.drawFence(17,9,17,13);this.drawFence(17,16,17,21);
    this.blockers.push({x:3*TILE_SIZE,y:9*TILE_SIZE,width:14*TILE_SIZE,height:7},{x:3*TILE_SIZE,y:21*TILE_SIZE,width:14*TILE_SIZE,height:7},{x:3*TILE_SIZE,y:9*TILE_SIZE,width:7,height:12*TILE_SIZE},{x:17*TILE_SIZE,y:9*TILE_SIZE,width:7,height:5*TILE_SIZE},{x:17*TILE_SIZE,y:16*TILE_SIZE,width:7,height:5*TILE_SIZE});
  }
  private drawAnimalPen():void{
    for(const kind of ['chicken','pig','cow'] as const){const zone=ANIMAL_PENS[kind],left=46,right=62,top=zone.top,bottom=zone.bottom,gate=top+5;
      this.building(48,top+1,4,3,kind==='chicken'?0x9f5638:kind==='pig'?0x7e4d42:0x8d4336,kind==='chicken'?0xe0b96d:kind==='pig'?0xc58b75:0xe6dfc9,true);
      this.drawFence(left,top,right,top);this.drawFence(left,bottom,right,bottom);this.drawFence(left,top,left,gate-1);this.drawFence(left,gate+2,left,bottom);this.drawFence(right,top,right,bottom);
      const gateBlocker:Rect={x:left*TILE_SIZE,y:gate*TILE_SIZE,width:7,height:2*TILE_SIZE};this.animalGateBlockers[kind]=gateBlocker;
      this.blockers.push({x:48*TILE_SIZE,y:(top+1)*TILE_SIZE+12,width:4*TILE_SIZE,height:2*TILE_SIZE+20},{x:left*TILE_SIZE,y:top*TILE_SIZE,width:(right-left)*TILE_SIZE,height:7},{x:left*TILE_SIZE,y:bottom*TILE_SIZE,width:(right-left)*TILE_SIZE,height:7},{x:left*TILE_SIZE,y:top*TILE_SIZE,width:7,height:(gate-top)*TILE_SIZE},gateBlocker,{x:left*TILE_SIZE,y:(gate+2)*TILE_SIZE,width:7,height:(bottom-gate-2)*TILE_SIZE},{x:right*TILE_SIZE,y:top*TILE_SIZE,width:7,height:(bottom-top)*TILE_SIZE});
      const trough=this.add.graphics().setDepth((bottom-2)*TILE_SIZE+18);trough.fillStyle(0x543c2b).fillRoundedRect(58*TILE_SIZE,bottom* TILE_SIZE-3*TILE_SIZE,38,18,4).fillStyle(0x9a7040).fillRoundedRect(58*TILE_SIZE+3,bottom*TILE_SIZE-3*TILE_SIZE+3,32,12,3).fillStyle(kind==='chicken'?0xd5b65d:kind==='pig'?0x9bc2cf:0xf0e9d2).fillRoundedRect(58*TILE_SIZE+7,bottom*TILE_SIZE-3*TILE_SIZE+6,24,5,2);
      const gateView=this.add.graphics().setDepth(gate*TILE_SIZE+20);gateView.fillStyle(0x67452f).fillRect(left*TILE_SIZE+4,gate*TILE_SIZE+3,5,58).fillRect(left*TILE_SIZE+23,gate*TILE_SIZE+3,5,58).fillStyle(0xd1a063).fillRect(left*TILE_SIZE+4,gate*TILE_SIZE+13,24,5).fillRect(left*TILE_SIZE+4,gate*TILE_SIZE+43,24,5);this.animalGateViews[kind]=gateView;
      const lockAt=tileToWorld(54,top+4),lock=this.add.container(lockAt.x,lockAt.y).setDepth(lockAt.y+30),icon=this.add.graphics();icon.fillStyle(0x1d3028,.82).fillRoundedRect(-23,-21,46,42,9).lineStyle(2,0xffe19a).strokeRoundedRect(-23,-21,46,42,9);icon.lineStyle(4,0xffe19a).strokeRoundedRect(-8,-12,16,19,7);icon.fillStyle(0xffe19a).fillRoundedRect(-12,-3,24,18,4).fillStyle(0x503b2d).fillCircle(0,4,3);lock.add(icon);lock.add(this.add.text(0,28,zone.label,{fontFamily:'monospace',fontSize:'11px',color:'#fff1cf',stroke:'#243729',strokeThickness:3}).setOrigin(.5));this.animalLocks[kind]=lock;
    }
  }
  private syncAnimalViews():void{
    const animals=this.coopGuest?this.guestAnimals:this.management.animals;
    const current=new Set(animals.map(animal=>animal.id));
    for(const [id,view] of this.animalViews)if(!current.has(id)){view.destroy();this.animalViews.delete(id);}
    for(const [index,animal] of animals.entries()){
      if(this.animalViews.has(animal.id))continue;
      const zone=ANIMAL_PENS[animal.kind],localIndex=animals.filter(item=>item.kind===animal.kind).findIndex(item=>item.id===animal.id),baseX=(53+(localIndex%4)*2)*TILE_SIZE+16,baseY=(zone.top+5+Math.floor(localIndex/4)*2)*TILE_SIZE+18;
      const view=this.add.container(baseX,baseY).setDepth(baseY+12),g=this.add.graphics();
      const body=animal.kind==='chicken'?0xf0dfb0:animal.kind==='pig'?0xe7a5a0:0xf1e8d6,outline=animal.kind==='chicken'?0x775536:animal.kind==='pig'?0x8e5a58:0x665d50;
      g.fillStyle(0x233a2a,.28).fillEllipse(0,11,42,12).fillStyle(body).lineStyle(2,outline).fillEllipse(0,0,34,24).strokeEllipse(0,0,34,24);
      g.fillStyle(body).fillCircle(14,-7,10).lineStyle(2,outline).strokeCircle(14,-7,10);
      if(animal.kind==='chicken'){g.fillStyle(0xdc5544).fillTriangle(10,-15,15,-21,18,-14).fillStyle(0xedaa32).fillTriangle(21,-8,29,-5,21,-2);}
      if(animal.kind==='pig'){g.fillStyle(0xf4c2bf).fillEllipse(22,-5,12,9).lineStyle(1,outline).strokeEllipse(22,-5,12,9).fillStyle(outline).fillCircle(21,-5,1).fillCircle(25,-5,1);}
      if(animal.kind==='cow'){g.fillStyle(0x54443b).fillEllipse(-5,-2,13,10).fillEllipse(7,4,9,7).fillStyle(0xdca899).fillEllipse(22,-5,13,10).fillStyle(outline).fillCircle(17,-10,1.5);}
      if(animal.kind!=='pig')g.fillStyle(outline).fillCircle(17,-10,1.5);
      for(const x of [-10,8])g.fillStyle(outline).fillRect(x,7,4,9).fillStyle(0xd0a36d).fillRect(x+1,14,3,2);
      view.add(g);this.animalViews.set(animal.id,view);
      this.tweens.add({targets:view,x:baseX+TILE_SIZE*2,duration:2500+index*190,yoyo:true,repeat:-1,ease:'Sine.inOut'});
      this.tweens.add({targets:view,y:baseY+3,duration:1300+index*120,yoyo:true,repeat:-1,ease:'Sine.inOut',onUpdate:()=>view.setDepth(view.y+12)});
    }
  }
  private drawPond():void{
    this.blockers.push({x:216,y:22*TILE_SIZE-8,width:304,height:208});
    const c=this.add.container(11*TILE_SIZE+16,25*TILE_SIZE).setDepth(25*TILE_SIZE-2),g=this.add.graphics();
    g.fillStyle(0x3a5736).fillEllipse(0,8,295,205).fillStyle(0x84613d).fillEllipse(0,1,286,194).fillStyle(0xd2ae6e).fillEllipse(0,-2,268,178).fillStyle(0x348792).fillEllipse(0,-5,246,157).fillStyle(0x469fa4).fillEllipse(-4,-12,180,103).fillStyle(0x66b7ad).fillEllipse(-55,-36,56,13).fillEllipse(47,31,42,10).fillStyle(0x2e747d).fillEllipse(38,-9,32,9).fillEllipse(-2,34,25,7);
    for(const [x,y] of [[-107,-25],[99,23],[-45,53],[77,-44]])g.fillStyle(0x9bd274).fillRect(x,y,10,3).fillStyle(0x568b48).fillRect(x+3,y-4,4,6);
    c.add(g);
  }
  private flower(x:number,y:number):void{const g=this.add.graphics();g.fillStyle(0x3c753f).fillRect(x-1,y-2,2,7).fillStyle(0xf2d36b).fillRect(x-3,y-5,3,3).fillRect(x+1,y-5,3,3).fillRect(x-1,y-7,3,3).fillStyle(0xf5f0d5).fillRect(x,y-5,2,2);}
  private createPlayer():void{
    this.position=tileToWorld(23,8);
    this.player=this.add.sprite(this.position.x,this.position.y,'farmer',0).setOrigin(.5,1).setScale(1.5).setDepth(this.position.y);
  }
  update(_time: number, delta: number): void {
    for(const [id,target] of this.peerTargets){
      const sprite=this.peers.get(id);if(!sprite)continue;
      if(Date.now()-target.at>15000){sprite.destroy();this.peers.delete(id);this.peerLabels.get(id)?.destroy();this.peerLabels.delete(id);this.peerTargets.delete(id);continue;}
      const dx=target.x-sprite.x,dy=target.y-sprite.y,blend=1-Math.exp(-Math.min(delta,40)/90);
      sprite.x+=dx*blend;sprite.y+=dy*blend;sprite.setDepth(sprite.y);
      this.peerLabels.get(id)?.setPosition(sprite.x,sprite.y-sprite.displayHeight-4).setDepth(sprite.y+2);
      const moving=Math.abs(dx)+Math.abs(dy)>1;
      const direction=Math.abs(dx)>Math.abs(dy)?(dx<0?2:1):(dy<0?3:0);
      sprite.setFrame(direction*3+(moving?1+Math.floor(_time/160)%2:0));
    }
    const blocked=this.isGameMenuOpen();
    if(blocked!==this.menuBlocked){
      this.menuBlocked=blocked;this.input.keyboard?.resetKeys();this.touchPointers.clear();this.touchAxes={x:0,y:0};
      if(this.input.keyboard){this.input.keyboard.enabled=!blocked;this.input.keyboard.manager.preventDefault=!blocked;}
    }
    if(this.coopChannel&&_time-this.coopLastPosition>=120){this.coopLastPosition=_time;void this.coopChannel.send({type:'broadcast',event:'position',payload:{id:this.coopId,name:this.coopName,x:this.position.x,y:this.position.y}});}
    for(const kind of ['chicken','pig','cow'] as const)if(this.management.animalZonesUnlocked[kind]){if(this.animalLocks[kind]){this.animalLocks[kind]!.destroy();delete this.animalLocks[kind];}this.animalGateViews[kind]?.destroy();delete this.animalGateViews[kind];const gate=this.animalGateBlockers[kind];if(gate){const index=this.blockers.indexOf(gate);if(index>=0)this.blockers.splice(index,1);delete this.animalGateBlockers[kind];}}
    if(_time>=this.nextHudRefresh){this.nextHudRefresh=_time+500;this.updateCountdown(Date.now());this.updateHoveredCrop(undefined);this.syncAnimalViews();}
    if(_time>=this.nextCropRefresh){
      this.nextCropRefresh=_time+250;
      for(const plot of this.farm.plots.values()){
        const key=`${plot.col},${plot.row}`,stage=plot.plantedAt===null?null:this.farm.stage(plot,Date.now());
        if(this.plotStages.get(key)!==stage)this.drawPlot(plot.col,plot.row);
      }
    }
    const input=blocked?{x:0,y:0}:{x:Phaser.Math.Clamp(Number(this.keys.right.isDown||this.keys.right2.isDown)-Number(this.keys.left.isDown||this.keys.left2.isDown)+this.touchAxes.x,-1,1),y:Phaser.Math.Clamp(Number(this.keys.down.isDown||this.keys.down2.isDown)-Number(this.keys.up.isDown||this.keys.up2.isDown)+this.touchAxes.y,-1,1)};
    const previousTile=worldToTile(this.position.x,this.position.y);
    const beforeMove={...this.position};this.position=move(this.position,input,105,Math.min(delta,40)/1000,this.blockers);
    this.position.x=Phaser.Math.Clamp(this.position.x,2*TILE_SIZE+12,MAP_WIDTH-2*TILE_SIZE-12);
    this.position.y=Phaser.Math.Clamp(this.position.y,2*TILE_SIZE+12,MAP_HEIGHT-2*TILE_SIZE-12);
    if(!this.farmReady){this.movementBeforeFarmReady.x+=this.position.x-beforeMove.x;this.movementBeforeFarmReady.y+=this.position.y-beforeMove.y;}
    this.player.setPosition(this.position.x,this.position.y);
    if(input.x||input.y)this.direction=input.x<0?'west':input.x>0?'east':input.y<0?'north':'south';
    const facingRow:Record<string,number>={south:0,west:2,east:1,north:3};
    const frame=input.x||input.y?1+Math.floor(_time/160)%2:0;
    this.player.setFrame(facingRow[this.direction]*3+frame);
    this.player.setDepth(this.position.y);
    if(input.x||input.y){const currentTile=worldToTile(this.position.x,this.position.y);if(currentTile.x!==previousTile.x||currentTile.y!==previousTile.y)this.scheduleAutoSave();}
  }
}
