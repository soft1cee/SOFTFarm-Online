import { MiniFarmPiP, projectMiniFarm, type MiniFarmView } from '../ui/miniFarm';
import '../ui/miniFarm.css';
import { mountStaffSelfGrant, type GrantOption } from '../ui/staffSelfGrant';
import { grantFashionPreview } from '../ui/grantFashionPreview';
import { fashionRarity,rarityBadge,fashionGachaMarkup,openFashionReveal } from '../ui/fashionGacha';
import '../ui/fashionGacha.css';
import { growthClock, growthRemaining } from '../simulation/rain';
import { ServerGrowthClock } from '../services/serverGrowthClock';
import { cropArtwork, cropArtFrame, CROP_ART_WIDTH,CROP_ART_HEIGHT,CROP_ART_ORIGIN_Y,type CropArtFrame } from '../world/cropArtwork';
import { needsWaterMarker,dryMarkerPixels,DRY_MARKER_WIDTH,DRY_MARKER_HEIGHT } from '../world/dryCropMarker';
import { needsHarvestMarker,harvestMarkerPixels,HARVEST_MARKER_WIDTH,HARVEST_MARKER_HEIGHT } from '../world/harvestReadyMarker';
import { animalArtwork,animalArtKey,ANIMAL_ART_WIDTH,ANIMAL_ART_HEIGHT,ANIMAL_ART_ORIGIN_Y,type AnimalPose } from '../world/animalArtwork';
import { cropVisualAddress, HARVEST_BATCH_SIZE, HARVEST_BATCH_WINDOW_MS, type HarvestIntent } from '../simulation/harvestInput';
import { farmNature } from '../world/nature';
import { FarmChat, CHAT_SELF } from '../ui/farmChat';
import { openLeaderboard } from '../ui/leaderboard';
import { FarmAudio } from '../services/farmAudio';
import { ANIMAL_ZONE_HOUSE_LEVEL, ANIMAL_ZONE_PRICES } from '../simulation/management';
import { HolidayEffects, preloadHoliday, SANTA_HAT, SANTA_HAT_ART } from '../world/holiday';
import { winter, winterPhase } from '../world/winter';
import { OUTFITS, isDetailedOutfit, isLegacyOutfit, isNewPremiumOutfit, outfitFrame, outfitPreview, type Outfit } from '../simulation/outfits';
import '../ui/staffMenu.css';
import {mountStaffItemGrid} from '../ui/staffItemGrid';
import { factoryMenuMarkup } from '../ui/factoryMenu';
import { houseMenuMarkup, houseCelebrationMarkup, housePriceValid, houseSaleOpen, type HouseTab } from '../ui/houseMenu';
const FISHING_ART=new Set(['wooden-rod','fishing-bait','fish-carp','fish-snakehead','fish-tilapia','shop-coupon']);
const FISHING_ITEMS:Record<string,string>={'wooden-rod':'เบ็ดตกปลาไม้','fishing-bait':'เหยื่อตกปลา','fish-carp':'ปลาตะเพียน','fish-snakehead':'ปลาช่อน','fish-tilapia':'ปลาทับทิม','shop-coupon':'บัตรส่วนลด 10%','chicken-feed':'อาหารไก่','pig-feed':'อาหารหมู','cow-feed':'อาหารวัว'};
type ObservedPlayer={id:string;name:string;online:boolean;x:number|null;y:number|null;gold?:number;outfit?:string;plots?:FarmSnapshot['plots'];items?:Record<string,number>;seeds?:Record<string,number>;hoes?:Record<string,number>};
type StaffRosterPlayer={id:string;name:string;online:boolean;warpable:boolean;coopWarpable?:boolean};
type WalkPeer={id:string;name:string;x:number;y:number;outfit?:string;wing?:unknown;hat?:boolean;fashion?:unknown};
type StaffWalkResult={id:string;name:string;map:string;x:number;y:number;revision:string;state:{plots:FarmSnapshot['plots'];houseLevel:number}|null;peers:WalkPeer[]};
type StaffVisit={target:string;map:string;name:string;revision:string;ownPlots:FarmSnapshot['plots'];ownPosition:{x:number;y:number};stopping:boolean};
import { FASHION_EFFECTS, GACHA_FASHION_IDS, fashionNames, newFashion, FASHION_SLOTS, EMPTY_FASHION, fashionSlot, normalizeFashion,toggleFashion,legacyFashion,type FashionSlot,type FashionItemId,type EquippedFashion,type FashionEffectId, type GachaFashionId } from '../simulation/fashionEffects';
import { animateFashion } from '../world/fashion';
type WingId=FashionEffectId;
type WingLayers=[Phaser.GameObjects.Graphics,Phaser.GameObjects.Graphics,Phaser.GameObjects.Graphics?];
type RenderedFashion=Partial<Record<FashionSlot,{id:WingId;layers:WingLayers}>>;
import { readSales } from '../admin/saleSettings';
import { landscape, oak, daylight } from '../world/landscape';
import { shrubArt,tilledArt } from '../world/meadowArt';
import Phaser from 'phaser';
import { MAP_COLUMNS, MAP_HEIGHT, MAP_ROWS, MAP_WIDTH, MAP_VISUAL_TOP, MAP_VISUAL_HEIGHT, TILE_SIZE, tileToWorld, worldToTile } from '../world/topDown';
import { move, type Rect } from '../simulation/movement';
import { bindFriendAutocomplete } from '../ui/friendAutocomplete';
import { bindBulkQuantity } from '../ui/bulkQuantity';
import { CanvasTouchGestures, type TouchPoint } from '../simulation/canvasTouchGestures';
import { CROPS, HOES, SEEDS, FarmingState, growthRate, ownsTilledPlot, cropName, plotCapacity, type PlotQuota, type Plot, type CropId, type Tool } from '../simulation/farming';
import { FarmManagement, type AnimalKind } from '../simulation/management';
import { FarmRepository, type FarmSnapshot } from '../services/farmRepository';
import { supabase } from '../services/supabase';
import { CoopPositionPublisher } from '../services/coopPositionPublisher';
import { AdaptiveCheck, DirtyBatch } from '../services/networkPolicy';
import { normalizeFarmSnapshot } from '../services/normalizeFarm';
import { toolSlots, hasThief, toolChoices, visibleTools } from '../ui/toolSlots';
import { initFarmTutorial, recordTutorialAction, destroyFarmTutorial } from '../ui/farmTutorial';
import { SeedGiftUi } from '../ui/seedGift';
import { setupAccountTabs } from '../ui/accountTabs';
import '../ui/touchLayout.css';

type TouchDirection = 'up'|'down'|'left'|'right';
type QueuedHarvest={action:'harvest'|'water';intent:HarvestIntent;room:string|null;target:string|null;account?:string;reset?:string;key:string};
type QueuedField={action:'hoe'|'seed';col:number;row:number;seed:string;hoe:'stone'|'iron'|'diamond';room:string;account?:string;reset?:string;key:string};
type QueuedCrop={x:number;y:number;tool:Tool;seed:string;field?:QueuedField;animalId?:number;feed?:AnimalKind;animalRoom?:string|null;animalAccount?:string;animalReset?:string;harvest?:QueuedHarvest};
import {fishingSpot,pondCastTarget} from '../world/pondGeometry';
import {pens as ANIMAL_PENS,isGardenTile,isVisualGardenTile,GARDEN_FENCE_SEGMENTS,plotAddress,plotPoint,road,cottage,lake} from '../world/valley';
import {penBarnArtwork,penFenceArtwork,penGateArtwork,penTroughArtwork,PEN_BARN_W,PEN_BARN_H,PEN_BARN_PAD_X,PEN_BARN_PAD_TOP} from '../world/penArt';
import {paintNorthernMeadow} from '../world/meadowArt';
import {cottageSpan,type CottageMark} from '../world/houseArt';
import {ThangThangNpc,preloadThangThang} from '../world/thangthang';
import type {KittenFocus} from '../simulation/kittenMotion';

export class FarmScene extends Phaser.Scene {
  private santaDrawRound=-1;
  private santaDrawBusy=false;
  private nextSantaDraw=0;

  private async trySantaDraw(now:number):Promise<void> {
    const round=Math.floor(now/1_800_000);
    if(this.seedGiftPreparing||!supabase||!this.farmReady||this.staffVisit||this.staffWalkTransition||this.santaDrawBusy||this.coopActBusy||this.fishingBusy||this.bulkPurchaseBusy||this.penPurchaseBusy||this.harvestInFlight
      ||now<this.nextSantaDraw||round===this.santaDrawRound||!winterPhase(now))return;
    this.santaDrawBusy=true;
    let ownsActionLock=false;
    try{
      await this.flushAutoSave();
      if(this.saveDirty||this.coopActBusy)return;
      this.coopActBusy=true;
      ownsActionLock=true;
      const {data,error}=await supabase.rpc('farm_santa_rewards_draw',{requested_round:round,p_revision:this.adminRevision}).abortSignal(AbortSignal.timeout(8000));
      if(error)throw error;
      const result=data as {status:string;awards?:string[];state?:FarmSnapshot};
      if(result?.status==='complete')this.santaDrawRound=round;
      if(result?.status==='complete'&&result.state)this.applyAdminUpdate(result.state);
      if(result?.status==='complete'&&result.awards?.length){
        const gifts=result.awards.map(id=>id===SANTA_HAT?'Santa Hat':id==='wing01'?'Wing01':id);
        this.farm.message='เลื่อนซานต้าส่ง '+gifts.join(' และ ')+' มาให้คุณ 🎅';
        this.refreshHud();
      }
    }catch(error){console.error('Santa reward delivery failed',error);}
    finally{
      if(ownsActionLock)this.coopActBusy=false;
      this.santaDrawBusy=false;
      this.nextSantaDraw=Date.now()+7500;
      if(this.saveDirty)this.scheduleAutoSave();
    }
  }

  private holiday!:HolidayEffects;
  private showNames=localStorage.getItem('farm.showNames')!=='off';
  private nature!:(now:number)=>void;
  private readonly trees:{x:number;y:number}[]=[];
  private winterEffect!: (now: number) => void;
  private lighting!:(now:number)=>void;
  private player!: Phaser.GameObjects.Sprite;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private blockers: Rect[] = [];
  private thangThang?:ThangThangNpc;
  private animalLocks:Partial<Record<AnimalKind,Phaser.GameObjects.Container>>={};
  private animalGateViews:Partial<Record<AnimalKind,Phaser.GameObjects.Graphics>>={};
  private animalGateBlockers:Partial<Record<AnimalKind,Rect>>={};
  private animalViews=new Map<number,Phaser.GameObjects.Container>();
  private position = { x: 0, y: 0 };
  private movementBeforeFarmReady={x:0,y:0};
  private direction = 'south';
  private outfitActions=new WeakMap<Phaser.GameObjects.Sprite,number>();
  private farm = new FarmingState();
  private hoePrices:Record<'stone'|'iron'|'diamond',number>={stone:HOES.stone.price,iron:HOES.iron.price,diamond:HOES.diamond.price};
  private animalPrices:Record<AnimalKind,number>={chicken:100,pig:300,cow:180};
  private plotViews = new Map<string, Phaser.GameObjects.Container>();
  private ownSoilHighlights=new Map<string,Phaser.GameObjects.Graphics>();
  private soilGlowAt=0;
  private reducedSoilMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  private plotVisualFrames = new Map<string, CropArtFrame | null>();
  private dryCropMarkers=new Map<string,Phaser.GameObjects.Image>();
  private harvestReadyMarkers=new Map<string,Phaser.GameObjects.Image>();
  private nextCropRefresh = 0;
  private nextHudRefresh = 0;
  private activePanel: 'shop'|'market'|'factory'|'inventory'|'gacha'|null = null;
  private gachaBusy=false;
  private gachaAdminRole?:boolean;
  private gachaAdminLookup=false;
  private requestGachaCatalog?:()=>void;
  private fashionCrate?:Phaser.GameObjects.Container;
  private gachaInFlight=false;
  private gachaAnimating=false;
  private gachaSkip?:()=>void;
  private gachaPopup?:ReturnType<typeof openFashionReveal>;
  private gachaEscapeHandled=false;
  private gachaLast?:GachaFashionId;
  private gachaHiddenItem?:GachaFashionId;
  private gachaMessage='';
  private gachaError=false;
  private shopTab: 'seeds'|'tools'|'animals'|'factory' = 'seeds';
  private shopCrop: 'turnip'|'carrot'|'potato'|'tomato'|'pumpkin' = 'potato';
  private hoveredPlot: { col: number; row: number } | null = null;
  private hoveredAnimal:number|null=null;
  private saveTimer?: number;
  private saveDeadline=0;
  private savePromise?: Promise<void>;
  private saveDirty = false;
  private bulkPurchaseBusy=false;
  private selfGrantBusy=false;
  private selfGrantSelection='';
  private bulkPurchaseInFlight=false;
  private bulkPurchaseRevision=0;
  private seedGiftRevision=0;
  private seedGiftUi?:SeedGiftUi;
  private seedGiftLocked=false;
  private seedGiftPreparing=false;
  private penPurchaseBusy=false;
  private penPurchaseInFlight=false;
  private farmSaveConflict=false;
  private readonly saveSource=crypto.randomUUID();
  private saleSettings:Record<string,boolean>={};
  private menuBlocked=false;
  private friendChannel?: ReturnType<NonNullable<typeof supabase>['channel']>;
  private friendRefreshTimer?: number;
  private friendRefreshRunning=false;
  private friendRefreshAgain=false;
  private socialNoticeKeys=new Set<string>();
  private socialNames=new Map<string,string>();
  private socialAlive=true;
  private accountFeedbackTimer?:number;
  private cloudActionBusy=false;
  private farmReady = false;
  private farmLoading = false;
  private farmBootAbort?:AbortController;
  private firstFarmPending=false;
  private openToolDropdown: Tool|null = null;
  private selectedFeedKind:AnimalKind='chicken';
  private touchPointers = new Map<number,TouchDirection>();
  private touchAxes = { x:0, y:0 };
  private gestureAxes={x:0,y:0};
  private canvasGestures?:CanvasTouchGestures;
  private pinchAnchor?:{world:TouchPoint;zoom:number};
  private mobileCameraDetached=false;
  private touchAbort?: AbortController;
  private catalogChannel?: ReturnType<NonNullable<typeof supabase>['channel']>;
  private channelRemovals=new Set<Promise<unknown>>();
  private farmChannel?: ReturnType<NonNullable<typeof supabase>['channel']>;
  private farmHud!: HTMLElement;
  private management = new FarmManagement();
  private repository = new FarmRepository();
  private authStatus!: HTMLElement;
  private coopOwner:string|null=null;
  private coopGuest=false;
  private coopGuestName='';
  private coopRoomKnown=false;
  private coopUiBusy=false;
  private ownSnapshot:FarmSnapshot|null=null;
  private coopChannel:ReturnType<NonNullable<typeof supabase>['channel']>|null=null;
  private resetToken?:string;
  private adminRevision=0;
  private harvestRevision=0;
  private quotaReady=false;
  private quotaEpoch=0;
  private quotaCheckedAt=0;
  private quotaPending?:Promise<boolean>;
  private harvestInFlight=false;
  private pendingHarvestKeys=new Set<string>();
  private pendingCropVisuals=new Map<string,QueuedHarvest>();
  private pendingFields=new Map<string,QueuedField>();
  private readonly serverGrowthClock=new ServerGrowthClock();
  private cropNow(plot:Plot,localNow=Date.now()):number{
    return this.coopOwner||(this.accountId&&plot.plantedBy&&plot.plantedBy!==this.accountId)?this.serverGrowthClock.now(localNow):localNow;
  }
  // Revision belongs to the currently displayed map, not the actor inventory.
  private mapRevision=0;
  private cropDrag: { id:number;x:number;y:number;tool:Tool;seed:string;seen:Set<string> } | null=null;
  private cropQueue:QueuedCrop[]=[];
  private drainingCrops=false;
  private coopBonusChecks=new AdaptiveCheck(2500,10000);
  private coopBonusPeerKey='';
  private accountId?:string;
  private cropOwnerNames=new Map<string,string>();
  private coopHeartbeat:number|undefined;
  private coopId='';
  private coopName='';
  private rankUsername='';
  private peerTargets=new Map<string,{x:number;y:number;fishing:boolean;fashion:EquippedFashion}>();
  private peers=new Map<string,Phaser.GameObjects.Sprite>();
  private peerLabels=new Map<string,Phaser.GameObjects.Text>();
  private coopActBusy=false;
  private houseLevel=1;
  private housePurchaseInFlight=false;
  private houseMenuRender?:()=>void;
  private equippedFashion:EquippedFashion={...EMPTY_FASHION};
  private selfFashionLayers:RenderedFashion={};
  private readonly makeFashionGraphics=()=>this.add.graphics();
  private peerFashionLayers=new Map<string,RenderedFashion>();
  private outfit:Outfit='gardener-man';
  private unlockedOutfits:string[]=[];
  private outfitLoaded=false;
  private outfitLoadPending?:Promise<void>;
  private housePanelGeneration=0;
  private housePanelBusy=false;
  private selectedThief:import('../simulation/farming').CropId='turnip';
  private guestHouseLevel=1;
  private houseView?:Phaser.GameObjects.Container;
  private houseSign?:Phaser.GameObjects.Container;
  private houseSignText?:Phaser.GameObjects.Text;
  private houseSignRawName='';
  private ownFarmUsername='';
  private staffFarmNames=new Map<string,string>();
  private houseBlocker?:Rect;
  private coopPositionPublisher=new CoopPositionPublisher();
  constructor() { super('farm'); }

  preload(): void {
    preloadHoliday(this);
    preloadThangThang(this);
    for(const id of Object.keys(OUTFITS))if(id!=='gardener-man')this.load.spritesheet(id,'/assets/characters/'+id+'.png',{frameWidth:isDetailedOutfit(id)?64:32,frameHeight:isDetailedOutfit(id)?96:48});
    this.load.spritesheet('farmer', '/assets/characters/farmer.png', { frameWidth: 32, frameHeight: 48 });
  }

  private stopLeaderboard?:()=>void;
  private fishingReadyAt:number|null=null;
  private discountUntil=0;
  private fishingDelay=0;
  private fishingBusy=false;
  private upgradePriceCatalog:Record<string,number>={};
  private fishingLine?:Phaser.GameObjects.Graphics;
  private peerFishingLines=new Map<string,Phaser.GameObjects.Graphics>();
  private lastCatch?:{id:string;name:string;visibleUntil:number};
  private staff=false;
  private staffHidden=false;
  private staffCoopVisit=false;
  private staffVisit?:StaffVisit;
  private staffWalkTransition=false;
  private staffWalkPending?:Promise<void>;
  private presencePending=false;
  private walkPeers=new Map<string,{sprite:Phaser.GameObjects.Sprite;label:Phaser.GameObjects.Text;x:number;y:number;fashion:EquippedFashion;layers:RenderedFashion}>();
  private refreshStaffRoster?:()=>Promise<void>;
  private nextStaffRoster=0;
  private staffPanelVersion=0;
  private nextWalk=0;
  private nextPresence=0;
  private nextRoleCheck=0;
  private rolePending=false;
  private observingId:string|null=null;
  private observingCoopPeer=false;
  private observedSprite?:Phaser.GameObjects.Sprite;
  private observationPlots?:FarmSnapshot['plots'];
  private nextObserve=0;
  private observeBusy=false;

  private updateSpecialState(snapshot:FarmSnapshot):void {
    this.fishingReadyAt=snapshot.fishingReadyAt??null;
    this.discountUntil=snapshot.discountUntil??0;
  }

  private shopPrice(price:number):number {
    return this.discountUntil>Date.now()?Math.ceil(price*0.9):price;
  }

  private nearFishingWater():boolean {
    const {x,y}=this.position;
    return fishingSpot(x,y);
  }

  private async doFishing(action:'cast'|'reel'|'rod'|'bait'|'coupon'):Promise<void>{
    if(this.seedGiftPreparing||!supabase||!this.farmReady||this.staffVisit||this.staffWalkTransition||this.observingId||this.fishingBusy||this.coopActBusy)return;
    this.fishingBusy=true;
    let ownsActionLock=false;
    try{
      if((action==='cast'||action==='reel')&&!this.nearFishingWater())throw new Error('เดินไปใกล้ขอบบ่อน้ำก่อน');
      this.scheduleAutoSave();
      await this.flushAutoSave();
      if(this.saveDirty||this.coopActBusy||this.observingId)throw new Error('กำลังบันทึก กรุณาลองใหม่');
      this.coopActBusy=true;
      ownsActionLock=true;
      const auto=action==='reel'&&document.querySelector<HTMLInputElement>('#fish-auto')!.checked;
      const {data,error}=await supabase.rpc('farm_fishing',{action:auto?'auto':action,spot_x:Math.round(this.position.x),spot_y:Math.round(this.position.y)});
      if(error)throw error;
      const result=data as {state:FarmSnapshot;reward:string|null;waitMs:number};
      this.applyAdminUpdate(result.state);
      if(this.activePanel&&(action==='rod'||action==='bait'||action==='coupon'))this.openPanel(this.activePanel);
      this.fishingDelay=Date.now()+Math.max(350,result.waitMs+100);
      if(result.reward){
        const seed=this.farm.seedVariants().find(item=>item.id===result.reward);
        const name=seed?cropName(seed.cropId)+' Lv.'+seed.level:(FISHING_ITEMS[result.reward]??result.reward);
        this.lastCatch={id:seed?.cropId??result.reward,name,visibleUntil:Date.now()+5500};
        this.farm.message='ตกได้ '+name+' ×1';
      }else this.farm.message=action==='cast'?'เหวี่ยงเบ็ดแล้ว · รอ 10 วินาที':action==='coupon'?'เปิดส่วนลดร้านค้า 10% แล้ว':'ซื้ออุปกรณ์ตกปลาแล้ว';
      this.refreshHud();
      if(this.activePanel)this.showPanelFeedback(this.farm.message);
    }catch(error){
      this.farm.message=String((error as {message?:string}).message??error);
      this.fishingDelay=Date.now()+1500;
      this.refreshHud();
      if(this.activePanel)this.showPanelFeedback(this.farm.message);
    }finally{
      if(ownsActionLock)this.coopActBusy=false;
      this.fishingBusy=false;
      if(this.saveDirty)this.scheduleAutoSave();
    }
  }

  private fishWithKey():void {
    if(this.farm.activeTool!=='fish'||!this.farmReady||this.isGameMenuOpen()||this.observingId||this.staffVisit)return;
    if(this.fishingReadyAt!==null&&Date.now()<this.fishingReadyAt)return;
    void this.doFishing(this.fishingReadyAt===null?'cast':'reel');
  }

  private isCasting():boolean {
    return this.farmReady&&!this.observingId&&!this.staffVisit&&!this.staffWalkTransition&&this.farm.activeTool==='fish'
      &&this.fishingReadyAt!==null&&this.nearFishingWater();
  }

  private removeFishingLine(id:string):void {
    this.peerFishingLines.get(id)?.destroy();
    this.peerFishingLines.delete(id);
  }

  private drawFishingLine(line:Phaser.GameObjects.Graphics,x:number,y:number,time:number):void {
    const [tx,ty]=pondCastTarget(x,y);
    const dx=tx-x,dy=ty-y,span=Math.hypot(dx,dy)||1;
    const ux=dx/span,uy=dy/span;
    const tipX=x+ux*20,tipY=y-24+uy*13+Math.sin(time/145)*1.5;
    const bobX=x+ux*75,bobY=y+uy*75+Math.sin(time/120)*2;
    line.clear().setVisible(true).setDepth(y+1);
    line.lineStyle(3,0x573924).lineBetween(x,y-15,tipX,tipY);
    line.lineStyle(1,0xffd38a).lineBetween(x,y-16,tipX,tipY);
    line.lineStyle(1,0xfff0c0,0.82).lineBetween(tipX,tipY,bobX,bobY);
    line.lineStyle(1,0xb2f2e3,0.55).strokeEllipse(bobX,bobY+1,10,4);
    line.fillStyle(0xeb6949).fillCircle(bobX,bobY,3);
    line.fillStyle(0xffe2b2).fillRect(bobX-1,bobY-2,2,2);
  }

  private watchFishing(signal:AbortSignal):void {
    document.addEventListener('visibilitychange',()=>{
      this.updateFarmAudio();
      if(!document.hidden){this.coopPositionPublisher.invalidate();this.coopBonusChecks.burst(Date.now(),30000);}
      else if(this.farmReady)void this.flushAutoSave();
      if(this.farmReady)this.updateFishingHud();
    },{signal});
    // Timers may be suspended. The server settles missed automatic rounds on resume.
    const background=window.setInterval(()=>{
      if(document.hidden&&this.farmReady&&this.farm.activeTool==='fish')this.updateFishingHud();
    },1000);
    signal.addEventListener('abort',()=>window.clearInterval(background));
  }

  private updateFishingHud():void {
    const hud=document.querySelector<HTMLElement>('#fishing-hud')!;
    hud.hidden=!this.farmReady||this.farm.activeTool!=='fish'||!!this.observingId||!!this.staffVisit||this.staffWalkTransition;
    const now=Date.now();
    const discount=document.querySelector<HTMLElement>('#shop-discount')!;
    const seconds=Math.max(0,Math.ceil((this.discountUntil-now)/1000));
    discount.hidden=seconds===0;
    if(seconds){
      if(!discount.firstElementChild)discount.innerHTML=this.itemArt('shop-coupon')+'<span></span>';
      discount.querySelector('span')!.textContent='ส่วนลด 10% · '+this.formatDuration(seconds*1000);
    }
    if(hud.hidden){this.fishingLine?.setVisible(false);hud.querySelector<HTMLInputElement>('input')!.checked=false;return;}
    const near=this.nearFishingWater();
    const bait=this.farm.productCount('fishing-bait');
    const wait=this.fishingReadyAt===null?0:Math.max(0,Math.ceil((this.fishingReadyAt-now)/1000));
    const status=document.querySelector<HTMLElement>('#fishing-status')!;
    const nextStatus=!near?'เดินไปที่ขอบบ่อน้ำ':wait?'รอปลากินเหยื่อ · '+wait+' วิ'
      :this.fishingReadyAt!==null?'พร้อมเก็บเบ็ด':bait>0?'พร้อมเหวี่ยงเบ็ด':'เหยื่อหมด';
    if(status.textContent!==nextStatus)status.textContent=nextStatus;
    document.querySelector('#fishing-bait-count')!.textContent='เหยื่อ '+bait;
    const progress=document.querySelector<HTMLProgressElement>('#fishing-progress')!;
    progress.hidden=!near||this.fishingReadyAt===null;
    progress.value=this.fishingReadyAt===null?0:Math.min(10000,Math.max(0,10000-(this.fishingReadyAt-now)));
    const caught=document.querySelector<HTMLElement>('#fishing-catch')!;
    const last=this.lastCatch;
    caught.hidden=!last||last.visibleUntil<=now;
    if(last&&!caught.hidden&&caught.dataset.result!==String(last.visibleUntil)){
      caught.dataset.result=String(last.visibleUntil);
      caught.innerHTML=this.itemArt(last.id)+'<span></span>';
      caught.querySelector('span')!.textContent='ตกได้ '+last.name+' ×1';
    }
    const cast=hud.querySelector<HTMLButtonElement>('button')!;
    cast.textContent=this.fishingReadyAt===null?'ตกปลา (E)':'เก็บเบ็ด (E)';
    cast.disabled=!near||!!wait||this.fishingBusy||(this.fishingReadyAt===null&&bait<1);
    const auto=hud.querySelector<HTMLInputElement>('input')!;
    if(!near||(bait<1&&this.fishingReadyAt===null))auto.checked=false;
    if(near&&!this.fishingBusy&&now>=this.fishingDelay){
      // A manually started cast also completes automatically.
      if(this.fishingReadyAt!==null&&!wait)void this.doFishing('reel');
      else if(auto.checked&&this.fishingReadyAt===null&&bait>0)void this.doFishing('cast');
    }
  }

  private updateStaff(time:number):void {
    if(!supabase||!this.farmReady||document.hidden)return;
    if(time>=this.nextRoleCheck&&!this.rolePending){
      this.nextRoleCheck=time+5000;this.rolePending=true;
      void Promise.resolve(supabase.rpc('farm_is_staff')).then(({data,error})=>{
        if(error)return;
        const wasStaff=this.staff;this.staff=data===true;
        if(wasStaff!==this.staff&&this.activePanel==='gacha'&&!this.gachaBusy)this.openFashionGacha();
        if(wasStaff!==this.staff)this.houseMenuRender?.();
        if(this.staff&&!wasStaff){this.clearWalkPeers();if(this.activePanel==='inventory'&&this.canSelfGrant())this.openPanel('inventory');}
        if(!this.staff){
          this.staffHidden=false;
          if(wasStaff&&this.staffCoopVisit&&this.coopGuest)void this.leaveCoop().catch(console.error);
          document.getElementById('staff-self-grant')?.remove();
          if(this.staffVisit)void this.endStaffWalk('สิทธิ์ผู้ดูแลถูกยกเลิก');
          const panel=document.querySelector<HTMLElement>('#shop-panel')!;
          if(panel.dataset.mode==='staff'){panel.hidden=true;this.refreshStaffRoster=undefined;}
        }
        const button=document.querySelector<HTMLButtonElement>('[data-action="staff"]')!;
        button.hidden=!this.staff;
        if(!this.staff&&this.observingId)this.stopObservation();
      }).finally(()=>{this.rolePending=false;});
    }
    if(this.staffVisit){
      if(time>=this.nextWalk&&!this.staffWalkPending&&!this.staffVisit.stopping){
        this.nextWalk=time+1400;
        this.staffWalkPending=this.refreshStaffWalk(this.staffVisit).finally(()=>{this.staffWalkPending=undefined;});
      }
    }else if(time>=this.nextPresence&&!this.staff&&!this.staffWalkTransition&&!this.presencePending){
      this.nextPresence=time+1400;this.presencePending=true;
      const room=this.coopOwner,client=supabase;
      const args={px:Math.round(this.position.x),py:Math.round(this.position.y),room};
      void (async()=>{
        try{
          const {data,error}=await client.rpc('farm_publish_presence_with_staff',args).abortSignal(AbortSignal.timeout(5000));
          if(error){if(!this.staffVisit&&!this.staff&&this.coopOwner===room)this.clearWalkPeers();return;}
          if(!this.staffVisit&&!this.staff&&this.coopOwner===room)this.renderWalkPeers((data??[]) as WalkPeer[],true);
        }catch{if(!this.staffVisit&&!this.staff&&this.coopOwner===room)this.clearWalkPeers();}
        finally{this.presencePending=false;}
      })();
    }
    const panel=document.querySelector<HTMLElement>('#shop-panel')!;
    if(this.staff&&this.refreshStaffRoster&&!panel.hidden&&panel.dataset.mode==='staff'&&time>=this.nextStaffRoster){
      this.nextStaffRoster=time+10000;void this.refreshStaffRoster();
    }
    if(this.observingId&&time>=this.nextObserve&&!this.observeBusy){
      this.nextObserve=time+1400;
      void this.refreshObservation(this.observingId);
    }
  }

  private renderWalkPeers(rows:WalkPeer[],staffLabels:boolean):void {
    const live=new Set<string>();
    for(const row of rows){
      if(!row||typeof row.id!=='string'||row.id===this.accountId||!Number.isFinite(row.x)||!Number.isFinite(row.y))continue;
      live.add(row.id);
      let peer=this.walkPeers.get(row.id);
      const outfit=row.outfit&&Object.hasOwn(OUTFITS,row.outfit)&&row.outfit!=='gardener-man'?row.outfit:'farmer';
      const x=Phaser.Math.Clamp(row.x,0,MAP_WIDTH),y=Phaser.Math.Clamp(row.y,0,MAP_HEIGHT);
      if(!peer){
        const sprite=this.add.sprite(x,y,outfit,0).setOrigin(.5,1).setScale(isDetailedOutfit(outfit)?0.75:1.5);
        const label=this.add.text(x,y,'',{fontSize:'12px',color:'#fff2cb',backgroundColor:'#26392c',padding:{x:4,y:2}}).setOrigin(.5,1);
        peer={sprite,label,x,y,fashion:{...EMPTY_FASHION},layers:{}};this.walkPeers.set(row.id,peer);
      }
      if(peer.sprite.texture.key!==outfit)peer.sprite.setTexture(outfit,0).setScale(isDetailedOutfit(outfit)?0.75:1.5);
      peer.label.setText((staffLabels?'[ผู้ดูแล] ':'')+String(row.name??'ผู้เล่น').slice(0,20));
      peer.x=x;peer.y=y;peer.fashion=normalizeFashion(row.fashion,row.wing,row.hat===true,false,Object.hasOwn(row,'fashion'));
    }
    for(const [id,peer] of this.walkPeers)if(!live.has(id)){
      this.destroyFashionLayers(peer.layers);this.holiday?.removeHat('walk:'+id);
      peer.sprite.destroy();peer.label.destroy();this.walkPeers.delete(id);
    }
  }
  private clearWalkPeers():void{this.renderWalkPeers([],false);}
  private safeStaffPosition(x:number,y:number):{x:number;y:number}{
    const clamp=(v:number,max:number)=>Phaser.Math.Clamp(v,2*TILE_SIZE+12,max-2*TILE_SIZE-12);
    for(let radius=24;radius<=192;radius+=16)for(let i=0;i<16;i++){
      const a=i*Math.PI/8,px=clamp(x+Math.cos(a)*radius,MAP_WIDTH),py=clamp(y+Math.sin(a)*radius,MAP_HEIGHT);
      if(!this.blockers.some(b=>px+8>b.x&&px-8<b.x+b.width&&py+2>b.y&&py-14<b.y+b.height))return{x:px,y:py};
    }
    return tileToWorld(25,9);
  }
  private applyStaffWalkState(state:NonNullable<StaffWalkResult['state']>):void{
    const level=Math.max(1,Math.min(10,Math.trunc(state.houseLevel??1)));
    if(level!==this.guestHouseLevel){this.guestHouseLevel=level;this.drawHouse();}
    this.applySharedPlots(state.plots??[]);
  }
  /** Full normal Co-op visit, with the server selecting and authorizing the
   * online target's active room. The legacy solo inspection remains read-only. */
  private async startStaffCoop(target:string):Promise<void>{
    if(!supabase||!this.staff||!this.farmReady||this.staffVisit||this.staffWalkTransition||this.observingId||this.coopActBusy||this.fishingBusy||this.santaDrawBusy||this.seedGiftPreparing||this.seedGiftLocked)
      throw new Error('ยังไม่สามารถเข้าฟาร์มได้ กรุณาลองใหม่');
    this.staffWalkTransition=true;
    try{
      await this.flushAutoSave();
      if(this.saveDirty||this.coopActBusy||this.fishingBusy||!this.staff)throw new Error('การบันทึกยังไม่พร้อม กรุณาลองใหม่');
      const {data,error}=await supabase.rpc('farm_staff_coop_target',{p_target:target}).abortSignal(AbortSignal.timeout(8000));
      const row=data as {map:string;name:string;x:number;y:number}|null;
      if(error||!row?.map||!row.name||!Number.isFinite(row.x)||!Number.isFinite(row.y))throw new Error('ฟาร์มนี้ยังไม่เปิด Co-op หรือผู้เล่นไม่ออนไลน์');
      if(this.coopGuest&&this.coopOwner!==row.map){await this.leaveCoop();if(this.coopGuest)throw new Error('ไม่สามารถออกจากฟาร์มเดิมได้');}
      if(!this.staff)throw new Error('สิทธิ์ผู้ดูแลเปลี่ยนแปลง');
      if(this.coopOwner!==row.map)await this.joinCoop(row.map,row.name);
      if(this.coopGuest)this.staffCoopVisit=true;
      this.position=this.safeStaffPosition(row.x,row.y);
      this.player.setPosition(this.position.x,this.position.y).setDepth(this.position.y);
      this.cameras.main.centerOn(this.position.x,this.position.y);
      this.coopPositionPublisher.invalidate();
      document.querySelector<HTMLElement>('#shop-panel')!.hidden=true;this.refreshStaffRoster=undefined;
      this.farm.message='เข้าร่วม Co-op '+row.name;this.refreshHud();
    }finally{this.staffWalkTransition=false;}
  }
  private async startStaffWalk(target:string):Promise<void>{
    if(!supabase||!this.farmReady||!this.staff||this.staffVisit||this.staffWalkTransition||this.observingId||this.coopActBusy||this.fishingBusy||this.santaDrawBusy)
      throw new Error('กรุณารอให้รายการเดิมเสร็จก่อน');
    this.staffWalkTransition=true;
    try{
      await this.flushAutoSave();
      if(this.saveDirty||this.coopActBusy||this.fishingBusy||!this.staff)throw new Error('บันทึกฟาร์มไม่สำเร็จ กรุณาลองใหม่');
      const {data,error}=await supabase.rpc('farm_staff_walk',{p_target:target}).abortSignal(AbortSignal.timeout(8000));
      const row=data as StaffWalkResult|null;
      if(error||!row?.state||!Number.isFinite(row.x)||!Number.isFinite(row.y))throw new Error('ผู้เล่นไม่ได้อยู่ในเกมแล้ว หรือไม่สามารถวาร์ปได้');
      if(this.coopGuest){await this.leaveCoop();if(this.coopGuest)throw new Error('ออกจากฟาร์มเดิมไม่สำเร็จ');}
      if(!this.staff)throw new Error('สิทธิ์ผู้ดูแลถูกยกเลิก');
      const visit:StaffVisit={target,map:row.map,name:row.name,revision:row.revision,ownPlots:this.snapshot().plots,ownPosition:{...this.position},stopping:false};
      this.staffVisit=visit;
      this.rememberStaffFarmNames(row);
      await this.disconnectCoop();
      this.clearWalkPeers();this.applyStaffWalkState(row.state);this.drawHouse();
      this.position=this.safeStaffPosition(row.x,row.y);
      this.player.setPosition(this.position.x,this.position.y).setDepth(this.position.y);
      this.cameras.main.centerOn(this.position.x,this.position.y);
      this.renderWalkPeers(row.peers??[],false);
      this.nextWalk=0;this.cropDrag=null;this.clearCropPreviews();this.cropQueue=[];this.pendingHarvestKeys.clear();this.openToolDropdown=null;
      document.body.classList.add('staff-visiting');
      const banner=document.querySelector<HTMLElement>('#staff-follow')!;
      banner.hidden=false;
      banner.querySelector('span')!.textContent='กำลังเยี่ยม '+row.name+' · เดินได้ / ไม่แก้ข้อมูลฟาร์ม'+(this.staffHidden?' · ซ่อนตัว':'');
      const back=banner.querySelector('button')!;back.textContent='กลับฟาร์มตัวเอง';back.onclick=()=>void this.endStaffWalk();
      document.querySelector<HTMLElement>('#shop-panel')!.hidden=true;
      document.querySelector<HTMLElement>('#account-modal')!.hidden=true;
      this.refreshStaffRoster=undefined;this.refreshHud();
    }catch(e){if(this.staffVisit)void this.endStaffWalk();throw e;}
    finally{this.staffWalkTransition=false;}
  }
  private async refreshStaffWalk(visit:StaffVisit):Promise<void>{
    if(!supabase||visit.stopping)return;
    try{
      const {data,error}=await supabase.rpc('farm_staff_walk',{p_target:visit.target,p_map:visit.map,
        px:Math.round(this.position.x),py:Math.round(this.position.y),p_hidden:this.staffHidden,p_revision:visit.revision}).abortSignal(AbortSignal.timeout(5000));
      if(this.staffVisit!==visit||visit.stopping)return;
      const row=data as StaffWalkResult|null;
      if(error||!row||row.map!==visit.map){queueMicrotask(()=>void this.endStaffWalk('ผู้เล่นออกจากเกม เปลี่ยนฟาร์ม หรือเชื่อมต่อไม่ได้'));return;}
      visit.revision=row.revision;
      this.rememberStaffFarmNames(row);this.refreshHouseSign();
      if(row.state)this.applyStaffWalkState(row.state);
      this.renderWalkPeers(row.peers??[],false);
    }catch{if(this.staffVisit===visit&&!visit.stopping)queueMicrotask(()=>void this.endStaffWalk('การเชื่อมต่อขัดข้อง'));}
  }
  private async endStaffWalk(message='กลับฟาร์มของคุณแล้ว'):Promise<void>{
    const visit=this.staffVisit;if(!visit||visit.stopping)return;
    visit.stopping=true;this.staffWalkTransition=true;
    const panel=document.querySelector<HTMLElement>('#shop-panel')!;
    if(panel.dataset.mode==='staff'){panel.hidden=true;this.staffPanelVersion++;}
    try{
      await this.staffWalkPending?.catch(()=>{});
      await supabase?.rpc('farm_staff_walk_leave').abortSignal(AbortSignal.timeout(3000));
    }catch{/* Server lease expires after 7 seconds if cleanup cannot reach server. */}
    try{
      const latest=await this.repository.load().catch(()=>null);
      if(latest&&latest.resetToken!==this.resetToken){window.location.reload();return;}
      if(latest)this.applyAdminUpdate(latest);
      this.clearWalkPeers();
      this.position={...visit.ownPosition};this.player.setPosition(this.position.x,this.position.y).setDepth(this.position.y);
      this.cameras.main.centerOn(this.position.x,this.position.y);
      this.staffVisit=undefined;this.guestHouseLevel=1;this.drawHouse();
      this.applySharedPlots(latest?.plots??visit.ownPlots);
      if(this.staff){const room=await this.repository.ownRoom().catch(()=>null);if(room)await this.connectCoop(room,false).catch(console.error);}
      this.farm.message=message;this.refreshHud();
    }finally{
      this.staffWalkTransition=false;document.body.classList.remove('staff-visiting');
      const banner=document.querySelector<HTMLElement>('#staff-follow')!;banner.hidden=true;
      banner.querySelector('button')!.textContent='หยุดติดตาม';
      this.authStatus.textContent=message;
    }
  }

  private async refreshObservation(id:string):Promise<void>{
    if(this.observingCoopPeer){
      if(!this.peers.has(id))this.stopObservation();
      return;
    }
    if(!supabase)return;
    this.observeBusy=true;
    try{
      const {data,error}=await supabase.rpc('farm_observe',{target:id});
      if(this.observingId!==id)return;
      const target=(data as ObservedPlayer[]|null)?.[0];
      if(error||!target?.online||target.x===null||target.y===null){this.stopObservation();return;}
      const sprite=this.observedSprite!;
      const outfit=target.outfit&&Object.hasOwn(OUTFITS,target.outfit)&&target.outfit!=='gardener-man'?target.outfit:'farmer';
      sprite.setTexture(outfit).setScale(isDetailedOutfit(outfit)?0.75:1.5);
      sprite.setPosition(target.x,target.y).setDepth(target.y);
      this.applySharedPlots(target.plots??[]);
      const label=document.querySelector('#staff-follow span')!;
      label.textContent='กำลังติดตาม '+target.name+' · 🪙 '+(target.gold??0).toLocaleString();
    }finally{this.observeBusy=false;}
  }

  private stopObservation():void {
    if(!this.observingId)return;
    this.observingId=null;this.refreshHouseSign();
    const wasCoopPeer=this.observingCoopPeer;
    this.observingCoopPeer=false;
    this.observedSprite?.destroy();this.observedSprite=undefined;
    this.player.setVisible(true);
    this.cameras.main.startFollow(this.player,true,.08,.08);
    if(this.observationPlots)this.applySharedPlots(this.observationPlots);
    this.observationPlots=undefined;
    document.querySelector<HTMLElement>('#staff-follow')!.hidden=true;
    if(wasCoopPeer)return;
    void Promise.all([this.repository.ownRoom(),this.repository.load()]).then(async ([room,state])=>{
      if(this.observingId||this.coopOwner)return;
      if(state&&!this.saveDirty)this.applySharedPlots(state.plots);
      if(room)await this.connectCoop(room,false);
    }).catch(console.error);
  }

  private sendFarmChat(message:string):boolean {
    if(!this.farmReady||this.isGameMenuOpen()||this.observingId||this.staffVisit)return false;
    if(!this.chat.show(CHAT_SELF,this.player,'คุณ',message))return false;
    if(this.coopChannel&&!(this.staff&&this.staffHidden)){
      void this.coopChannel.send({type:'broadcast',event:'chat',payload:{id:this.coopId,message}});
    }
    return true;
  }

  private staffTargetAt(x:number,y:number):string|undefined {
    if(this.observingId&&this.observedSprite?.getBounds().contains(x,y))return this.observingId;
    let frontmost: {id:string;depth:number}|undefined;
    const targets=this.staffVisit?Array.from(this.walkPeers,([id,peer])=>[id,peer.sprite] as const):this.peers;
    for(const [id,sprite] of targets){
      if(!sprite.visible||!sprite.getBounds().contains(x,y))continue;
      if(!frontmost||sprite.depth>frontmost.depth)frontmost={id,depth:sprite.depth};
    }
    return frontmost?.id;
  }

  private async openStaffPanel(playerId?:string):Promise<void>{
    if(!supabase||!this.staff||this.staffWalkTransition||(this.observingId&&playerId!==this.observingId))return;
    const visit=this.staffVisit;
    if(visit&&(!playerId||visit.stopping||!this.walkPeers.has(playerId)))return;
    const client=supabase,panel=document.querySelector<HTMLElement>('#shop-panel')!,content=document.querySelector<HTMLElement>('#shop-content')!;
    this.activePanel=null;panel.hidden=false;panel.dataset.mode='staff';
    document.querySelector('#shop-title')!.textContent=visit?'ตรวจสอบผู้เล่น':'ผู้ดูแล · จัดการผู้เล่น';
    const panelVersion=++this.staffPanelVersion;this.refreshStaffRoster=undefined;
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{panel.hidden=true;this.refreshStaffRoster=undefined;};
    content.textContent='กำลังโหลดรายชื่อผู้เล่น…';
    const {data,error}=visit?{data:[{id:playerId,name:this.walkPeers.get(playerId!)?.label.text??visit.name,online:true,warpable:false}],error:null}:await client.rpc('farm_staff_roster');
    const current=()=>this.staff&&!panel.hidden&&panel.dataset.mode==='staff'&&panelVersion===this.staffPanelVersion&&this.staffVisit===visit&&!visit?.stopping;
    if(!current())return;
    content.replaceChildren();
    const visibility=document.createElement('label');
    visibility.className='staff-visibility-toggle';
    const toggle=document.createElement('input');
    toggle.type='checkbox';toggle.checked=this.staffHidden;toggle.setAttribute('role','switch');
    toggle.onchange=()=>{
      const hidden=this.staff&&toggle.checked;
      if(hidden===this.staffHidden)return;
      this.staffHidden=hidden;this.coopPositionPublisher.invalidate();
      const channel=this.coopChannel;
      if(channel&&this.coopId){
        if(hidden){
          // Remove the avatar and presence once; no hidden identity heartbeat.
          void channel.send({type:'broadcast',event:'position',payload:{id:this.coopId,hidden:true}});
          void channel.untrack();
        }else void channel.track({playerId:this.coopId});
      }
    };
    visibility.append(toggle,'ซ่อนตัวจากผู้เล่นเมื่อเยี่ยมฟาร์มหรือ Co-op');
    if(!visit)content.append(visibility);
    if(error){const message=document.createElement('p');message.textContent=error.message;content.append(message);return;}
    for(const row of (data??[]) as StaffRosterPlayer[])this.staffFarmNames.set(row.id,row.name);
    let roster=((data??[]) as StaffRosterPlayer[]).filter(row=>!playerId||row.id===playerId);
    const select=document.createElement('select');
    select.setAttribute('aria-label','รายชื่อผู้เล่นทั้งหมด');
    const search=document.createElement('input');search.type='search';search.placeholder='ค้นหาชื่อผู้เล่น';search.setAttribute('aria-label','ค้นหาชื่อผู้เล่น');
    search.hidden=!!playerId;
    const cards=document.createElement('div');cards.className='staff-player-list';cards.setAttribute('role','group');cards.setAttribute('aria-label','รายชื่อผู้เล่น');
    const count=document.createElement('p');count.className='staff-roster-count';
    const reload=document.createElement('button');reload.type='button';reload.textContent='รีเฟรช';
    if(playerId)select.disabled=true;
    const selected=()=>roster.find(row=>row.id===select.value);
    const renderRoster=()=>{
      const old=select.value,query=search.value.trim().toLowerCase();
      select.replaceChildren();cards.replaceChildren();
      for(const row of roster.filter(row=>row.name.toLowerCase().includes(query))){
        select.add(new Option((row.warpable?'🟢 ':row.online?'🟡 ':'⚪ ')+row.name+(row.warpable?' · ในเกม':row.online?' · ออนไลน์':' · ออฟไลน์'),row.id));
      }
      select.size=playerId?1:Math.min(5,Math.max(2,select.options.length));
      if(Array.from(select.options).some(option=>option.value===old))select.value=old;
      else if(select.options.length)select.selectedIndex=0;
      count.textContent='ทั้งหมด '+roster.length+' คน · ออนไลน์ '+roster.filter(row=>row.online).length+' คน';
      for(const row of roster.filter(row=>row.name.toLowerCase().includes(query))){
        const card=document.createElement('button');card.type='button';card.className='staff-player-card';
        card.dataset.staffPlayer=row.id;card.setAttribute('aria-pressed',String(select.value===row.id));
        const icon=document.createElement('span');icon.className='staff-player-avatar';icon.textContent=row.name.slice(0,1).toUpperCase();
        const name=document.createElement('b');name.textContent=row.name;
        const state=document.createElement('small');state.className=row.warpable?'online':row.online?'waiting':'offline';
        state.textContent=row.coopWarpable?'ออนไลน์ · เข้าร่วม Co-op ได้':row.warpable?'ออนไลน์ · ฟาร์มปิด Co-op':row.online?'ออนไลน์ · ยังไม่พร้อม':'ออฟไลน์';
        const detail=document.createElement('div');detail.append(name,state);card.append(icon,detail);
        card.onclick=()=>{if(this.staffWalkTransition||select.value===row.id)return;select.value=row.id;cards.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.staffPlayer===row.id)));void refresh();};
        cards.append(card);
      }
      return old!==select.value;
    };
    const info=document.createElement('p');info.className='staff-detail-status';info.setAttribute('role','status');
    const profile=document.createElement('div');profile.className='staff-profile';profile.hidden=true;
    const stock=document.createElement('div');stock.className='inventory-grid staff-inventory-grid';
    let detailVersion=0;
    let targetCounts:Record<string,number>={},adjustReady=false,adjustBusy=false;
    const refresh=async()=>{
      const requestVersion=++detailVersion;
      const targetId=select.value;profile.hidden=true;stock.replaceChildren();empty.hidden=true;adjustReady=false;targetCounts={};picker.update(targetCounts);syncAdjust();
      warp.disabled=!selected()?.coopWarpable||!!this.observingId;warp.textContent=selected()?.coopWarpable?'เข้าร่วม Co-op':selected()?.online?'ฟาร์มยังไม่เปิด Co-op':'ผู้เล่นไม่พร้อมเข้าร่วม';
      if(!targetId){info.textContent='ไม่พบผู้เล่นที่ตรงกับคำค้นหา';stock.replaceChildren();follow.disabled=true;syncAdjust();return;}
      syncAdjust();
      info.textContent='กำลังโหลดข้อมูลผู้เล่น…';
      const response=await client.rpc('farm_observe',{target:targetId}).abortSignal(AbortSignal.timeout(5000));
      if(!current()||select.value!==targetId||requestVersion!==detailVersion)return;
      const row=response.error?undefined:(response.data as ObservedPlayer[]|null)?.[0];
      info.textContent=response.error?'ไม่สามารถโหลดข้อมูลผู้เล่น กรุณาลองใหม่':row?'เหรียญ '+(row.gold??0).toLocaleString()+(row.online?' · ออนไลน์':' · ข้อมูลล่าสุดที่บันทึกไว้'):'ไม่พบข้อมูลผู้เล่นที่เลือก';
      follow.disabled=!row||(!selected()?.warpable&&!this.peers.has(targetId));
      stock.replaceChildren();
      if(row){
        profile.hidden=false;profile.replaceChildren();
        const outfit=row.outfit&&Object.hasOwn(OUTFITS,row.outfit)?row.outfit as Outfit:'gardener-man';
        const art=document.createElement('span');art.className='staff-outfit-preview';
        const image=document.createElement('span');image.className='staff-outfit-art'+(isDetailedOutfit(outfit)?' detailed':'');image.style.backgroundImage='url('+outfitPreview(outfit)+')';image.setAttribute('aria-hidden','true');art.append(image);
        const meta=document.createElement('div');const title=document.createElement('b');title.textContent=row.name;
        const character=document.createElement('small');character.textContent='ตัวละครปัจจุบัน: '+OUTFITS[outfit];
        const money=document.createElement('strong');money.textContent='🪙 '+(row.gold??0).toLocaleString('th-TH')+' เหรียญ';
        meta.append(title,character,money);profile.append(art,meta);
        const inventoryGroups=[
          ['seed',row.seeds??{}],
          ['item',row.items??{}],
          ['hoe',row.hoes??{}],
        ] as const;
        const labels=new Map(Array.from(items.options,option=>[option.value,option.textContent??option.value]));
        const seeds=new Map(this.farm.seedVariants().map(seed=>[seed.id,seed]));
        for(const [group,entries] of inventoryGroups)for(const [id,count] of Object.entries(entries)){
          const key=group+':'+id;targetCounts[key]=count;
          if(count<=0)continue;
          const seed=group==='seed'?seeds.get(id):undefined;
          const rarity=group==='item'?fashionRarity(id):undefined;
          const fashion=!!rarity;
          const card=document.createElement(visit?'article':'button');if(card instanceof HTMLButtonElement)card.type='button';
          card.className='inventory-card'+(fashion?' fashion-item':'');if(rarity)card.dataset.rarity=rarity;
          const icon=document.createElement('span');
          if(group==='hoe'&&Object.hasOwn(HOES,id))icon.innerHTML=this.itemArt('hoe-'+id);
          else if(seed)icon.innerHTML=this.itemArt(seed.cropId);
          else if(id.startsWith('crop-thief-'))icon.textContent='🧤';
          else if(Object.hasOwn(FASHION_EFFECTS,id))icon.innerHTML=grantFashionPreview(id,FASHION_EFFECTS[id as WingId].icon);
          else if(labels.has(key))icon.innerHTML=this.itemArt(id);
          else icon.textContent='📦';
          const detail=document.createElement('div');
          const name=document.createElement('b');name.textContent=labels.get(key)??id;
          const category=document.createElement('small');
          category.textContent=group==='hoe'?'จำนวนใช้คงเหลือ':group==='seed'?'เมล็ดพันธุ์':fashion?'ไอเทมพิเศษ':'ไอเทมในกระเป๋า';
          detail.append(name,category);if(rarity)detail.insertAdjacentHTML('beforeend',rarityBadge(rarity));
          const amount=document.createElement('strong');amount.textContent='×'+count;
          card.append(icon,detail,amount);
          if(card instanceof HTMLButtonElement){card.disabled=!labels.has(key);card.onclick=()=>{items.value=key;picker.select(key);syncAdjust();qty.focus();};}
          stock.append(card);
        }
      }
      empty.hidden=stock.childElementCount>0;adjustReady=!!row&&!visit;picker.update(targetCounts);syncAdjust();
    };
    const follow=document.createElement('button');follow.textContent='ติดตามแบบไม่แสดงตัว';
    const warp=document.createElement('button');warp.type='button';warp.textContent='วาร์ปไปหา';
    warp.onclick=async()=>{
      if(!current()||this.staffWalkTransition||!selected()?.coopWarpable)return;
      warp.disabled=true;follow.disabled=true;select.disabled=true;
      try{await this.startStaffCoop(select.value);}
      catch(e){if(current())info.textContent=String((e as Error).message??e);}
      finally{if(current()){select.disabled=!!playerId;warp.disabled=!selected()?.coopWarpable;follow.disabled=!selected()?.warpable;}}
    };
    follow.onclick=async()=>{
      if(this.staffWalkTransition||!this.staff||!current())return;
      follow.disabled=true;
      const targetId=select.value;
      await this.flushAutoSave();
      if(this.saveDirty||this.coopActBusy||this.fishingBusy||this.staffWalkTransition||!current()){follow.disabled=false;return;}
      const peer=this.peers.get(targetId);
      if(peer){
        this.observingCoopPeer=true;
        this.cameras.main.startFollow(peer,true,.14,.14);
      }else{
        const {data:latest,error:lookupError}=await client.rpc('farm_observe',{target:targetId});
        if(!current()||this.staffWalkTransition)return;
        if(lookupError||!(latest as ObservedPlayer[]|null)?.[0]?.online){await refresh();return;}
        if(this.coopGuest){
          await this.leaveCoop();
          if(this.coopGuest||panel.hidden){follow.disabled=false;return;}
        }
        await this.disconnectCoop();
        this.observationPlots=this.snapshot().plots;
        this.observedSprite=this.add.sprite(this.position.x,this.position.y,'farmer',0).setOrigin(.5,1);
        this.cameras.main.startFollow(this.observedSprite,true,.14,.14);
      }
      this.observingId=targetId;this.refreshHouseSign();
      this.player.setVisible(false);
      const banner=document.querySelector<HTMLElement>('#staff-follow')!;
      banner.hidden=false;
      banner.querySelector('span')!.textContent='กำลังติดตาม '+(select.selectedOptions[0]?.textContent??'ผู้เล่น');
      banner.querySelector('button')!.textContent='หยุดติดตาม';banner.querySelector('button')!.onclick=()=>this.stopObservation();
      panel.hidden=true;
      void this.refreshObservation(targetId);
    };
    const items=document.createElement('select');
    const choices=[
      ...this.farm.seedVariants().map(seed=>['seed:'+seed.id,cropName(seed.cropId)+' Lv.'+seed.level]),
      ...CROPS.map(crop=>['item:crop-thief-'+crop.id,'ที่ขโมย'+crop.name]),
      ...Object.entries(HOES).map(([id,hoe])=>['hoe:'+id,hoe.name]),
      ...Object.entries({...FISHING_ITEMS,[SANTA_HAT]:'Santa hat',...fashionNames,egg:'ไข่',bacon:'เบคอน',milk:'นม',turnip:'หัวผักกาด',potato:'มันฝรั่ง',carrot:'แครอท',tomato:'มะเขือเทศ',pumpkin:'ฟักทอง'}),
    ];
    for(const [id,name] of choices)items.add(new Option(name,id.includes(':')?id:'item:'+id));
    items.setAttribute('aria-label','ไอเทม');items.hidden=true;
    const qty=document.createElement('input');qty.type='number';qty.min='1';qty.max='1000000';qty.step='1';qty.value='1';qty.inputMode='numeric';qty.setAttribute('aria-label','จำนวน');
    const form=document.createElement('form');form.className='staff-items';const qtyLabel=document.createElement('label');qtyLabel.className='staff-item-quantity';qtyLabel.textContent='จำนวนไอเทม';qtyLabel.append(qty);form.append(items,qtyLabel);
    for(const [value,label] of [['1','เพิ่มไอเทม'],['-1','นำไอเทมออก']]){
      const button=document.createElement('button');button.value=value;button.textContent=label;form.append(button);
    }
    const choicesForGrid=Array.from(items.options,o=>{
      const [group,id]=o.value.split(':') as [string,string];
      const seed=group==='seed'?this.farm.seedVariants().find(s=>s.id===id):undefined;
      const category=group==='seed'?'เมล็ดพันธุ์':group==='hoe'?'อุปกรณ์':fashionRarity(id)?'แฟชั่น':id.endsWith('-feed')?'อาหารสัตว์':FISHING_ART.has(id)?'ตกปลา':CROPS.some(c=>c.id===id)||['egg','bacon','milk'].includes(id)?'ผลผลิต':'อื่น ๆ';
      const art=seed?this.itemArt(seed.cropId):group==='hoe'?this.itemArt('hoe-'+id):id.startsWith('crop-thief-')?'🧤':Object.hasOwn(FASHION_EFFECTS,id)?grantFashionPreview(id,FASHION_EFFECTS[id as WingId].icon):this.itemArt(id);
      return {id:o.value,name:o.textContent??id,group:category,art};
    });
    const picker=mountStaffItemGrid(form,choicesForGrid,items.value,id=>{items.value=id;qty.value='1';syncAdjust();});
    const syncAdjust=()=>{
      const valid=adjustReady&&!adjustBusy&&!visit&&current(),n=Number(qty.value);
      const validQty=Number.isSafeInteger(n)&&n>=1&&n<=1000000;
      picker.setBusy(!valid);qty.disabled=!valid;
      form.querySelector<HTMLButtonElement>('button[value="1"]')!.disabled=!valid||!validQty;
      form.querySelector<HTMLButtonElement>('button[value="-1"]')!.disabled=!valid||!validQty||n>(targetCounts[items.value]??0);
    };
    qty.oninput=syncAdjust;
    form.onsubmit=async event=>{
      event.preventDefault();
      const button=event.submitter as HTMLButtonElement|null;
      const n=Number(qty.value),delta=n*Number(button?.value),target=select.value,item=items.value;
      if(visit||adjustBusy||!adjustReady||!button||button.disabled||!Number.isSafeInteger(delta)||!delta||n<1||n>1000000||!target||!item||!current()||this.staffWalkTransition||delta<0&&-delta>(targetCounts[item]??0))return;
      adjustBusy=true;syncAdjust();
      try{await this.repository.adjustItem(target,item,delta);if(current())await refresh();}
      catch(error){if(current())info.textContent=String((error as {message?:string}).message??error);}
      finally{adjustBusy=false;if(current())syncAdjust();}
    };
    select.onchange=()=>void refresh();
    search.oninput=()=>{if(renderRoster())void refresh();};
    let rosterPending=false;
    this.refreshStaffRoster=async()=>{
      if(visit||rosterPending||!current()||this.staffWalkTransition)return;
      rosterPending=true;reload.disabled=true;
      try{
        const response=await client.rpc('farm_staff_roster').abortSignal(AbortSignal.timeout(5000));
        if(response.error||!current())return;
        for(const row of (response.data??[]) as StaffRosterPlayer[])this.staffFarmNames.set(row.id,row.name);
        const next=((response.data??[]) as StaffRosterPlayer[]).filter(row=>!playerId||row.id===playerId);
        if(JSON.stringify(next)===JSON.stringify(roster))return;
        const prior=selected();roster=next;const changed=renderRoster();
        warp.disabled=!selected()?.coopWarpable||!!this.observingId;warp.textContent=selected()?.coopWarpable?'เข้าร่วม Co-op':selected()?.online?'ฟาร์มยังไม่เปิด Co-op':'ผู้เล่นไม่พร้อมเข้าร่วม';
        follow.disabled=!selected()?.warpable;
        if(changed||prior?.online!==selected()?.online||prior?.warpable!==selected()?.warpable||prior?.coopWarpable!==selected()?.coopWarpable)void refresh();
      }catch{/* Keep existing list if a temporary network error occurs. */}
      finally{rosterPending=false;reload.disabled=false;}
    };
    reload.onclick=()=>void this.refreshStaffRoster?.();
    follow.disabled=true;warp.hidden=!!this.observingId;
    renderRoster();this.nextStaffRoster=this.time.now+10000;
    if(visit)this.refreshStaffRoster=undefined;
    follow.hidden=!!this.observingId;
    const toolbar=document.createElement('div');toolbar.className='staff-inventory-toolbar';select.className='staff-roster-list';toolbar.append(search,reload,select,warp,follow);
    const heading=document.createElement('h3');heading.textContent='กระเป๋าผู้เล่น';
    const empty=document.createElement('p');empty.className='empty-market';empty.hidden=true;empty.textContent='กระเป๋าว่าง';
    select.hidden=true;select.setAttribute('aria-hidden','true');select.tabIndex=-1;
    const lead=document.createElement('p');lead.className='staff-menu-lead';
    lead.textContent=visit?'โหมดตรวจสอบระหว่างเยี่ยมฟาร์ม · ดูข้อมูลได้เท่านั้น ไม่แก้ไขข้อมูลผู้เล่น':'เลือกผู้เล่นเพื่อดูข้อมูลและเข้าร่วมฟาร์ม Co-op ที่เปิดอยู่ ไม่ต้องเป็นเพื่อน';
    toolbar.replaceChildren(search,reload,select);
    const actions=document.createElement('div');actions.className='staff-actions';actions.append(warp);
    if(visit)content.append(lead,profile,info,heading,stock,empty);
    else content.append(lead,count,toolbar,cards,actions,profile,info,heading,stock,empty,form);
    void refresh();
  }

  private farmAudio!:FarmAudio;
  private miniFarm?:MiniFarmPiP;
  private chat!:FarmChat;

  create(): void {
    this.farmAudio=new FarmAudio();
    this.miniFarm=new MiniFarmPiP(()=>this.miniFarmView());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.miniFarm?.destroy());
    const audioEvents=new AbortController();
    const startAudio=()=>{
      if(this.farmReady&&document.body.classList.contains('game-ready'))this.farmAudio.start();
    };
    window.addEventListener('pointerdown',startAudio,{capture:true,signal:audioEvents.signal});
    window.addEventListener('keydown',startAudio,{capture:true,signal:audioEvents.signal});
    this.watchFishing(audioEvents.signal);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{
      audioEvents.abort();
      this.stopLeaderboard?.();
      this.farmAudio.destroy();
      destroyFarmTutorial();
      this.destroyFashionLayers(this.selfFashionLayers);for(const rendered of this.peerFashionLayers.values())this.destroyFashionLayers(rendered);this.peerFashionLayers.clear();
      this.dryCropMarkers.clear();this.harvestReadyMarkers.clear();this.ownSoilHighlights.clear();
    });
    this.cameras.main.setBackgroundColor('#25452e');
    this.drawGround(); this.drawDecor(); this.drawHouse(); this.drawFashionCrate(); this.createPlayer();
    this.thangThang=new ThangThangNpc(this);
    this.chat=new FarmChat(this,message=>this.sendFarmChat(message));
    this.nature=farmNature(this,this.trees);
    this.winterEffect = winter(this);
    this.holiday=new HolidayEffects(this);
    this.lighting=daylight(this,()=>this.houseView); this.lighting(Date.now());
    this.farmHud = document.querySelector('#farm-hud')!;
    this.authStatus=document.querySelector('#auth-status')!;
    this.bindAuthUi();
    document.querySelector<HTMLButtonElement>('#fish-cast')!.onclick=()=>this.fishWithKey();
    const fishingSign=this.add.text(1178,1250,'🎣 บ่อตกปลา',{fontSize:'14px',color:'#fff1bf',backgroundColor:'#294e48',padding:{x:8,y:4}}).setOrigin(.5).setDepth(1251);
    fishingSign.setResolution(2);
    this.bindAccountModal();
    this.bindCoop();
    this.bindRealtime();
    this.refreshHud();
    this.input.keyboard!.on('keydown-SPACE', () => this.useTool());
    for(const [index,key] of ['ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN'].entries()){
      this.input.keyboard!.on('keydown-'+key,()=>{
        const unlocked=Object.values(this.management.animalZonesUnlocked).some(Boolean);
        const tool=visibleTools(this.farm,unlocked)[index];
        if(tool)this.selectTool(tool);
      });
    }
    // Context menu remains native except when opening a validated co-op peer gift.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if(pointer.wasTouch||this.canvasGestures?.isTouchContext(pointer.event as MouseEvent)||pointer.rightButtonDown())return;
      this.worldPress(pointer,pointer);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if(pointer.wasTouch)return;
      this.updateHoveredCrop(pointer);
      this.extendCropDrag(pointer);
      const point=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
      this.input.setDefaultCursor(this.fashionCrateContains(point.x,point.y)&&this.nearFashionCrate()?'pointer':'default');
    });
    for(const event of ['pointerup','pointerupoutside','gameout']){
      this.input.on(event,()=>{this.cropDrag=null;});
    }
    // Capture the movement keys so arrow keys never scroll the browser, and
    // clear held keys if the tab loses focus before Phaser receives keyup.
    this.keys = this.input.keyboard!.addKeys({ up: 'W', down: 'S', left: 'A', right: 'D', up2: 'UP', down2: 'DOWN', left2: 'LEFT', right2: 'RIGHT' }, true) as Record<string, Phaser.Input.Keyboard.Key>;
    const resetKeyboard = (): void => { this.input?.keyboard?.resetKeys(); };
    const isEditing = (target:EventTarget|null):boolean => target instanceof HTMLElement &&
      (target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable="true"]'));
    // Keep Phaser's global key captures away from text fields, including
    // Space and arrows. Leave the browser's default text editing intact.
    let friendEscapeHandled=false;
    const protectTextInput = (event:KeyboardEvent):void => {
      if(event.key==='Escape'&&friendEscapeHandled){if(event.type==='keyup')friendEscapeHandled=false;event.preventDefault();event.stopPropagation();return;}
      if(event.key==='Escape'&&this.gachaEscapeHandled){if(event.type==='keyup')this.gachaEscapeHandled=false;event.preventDefault();event.stopPropagation();return;}
      if(this.gachaPopup?.dialog.open){
        if(event.key==='Escape'&&event.type==='keydown'){this.gachaEscapeHandled=true;event.preventDefault();if(this.gachaAnimating)this.gachaSkip?.();else this.closeGachaPopup();}
        event.stopPropagation();return;
      }
      if(event.type==='keydown'&&event.target instanceof HTMLInputElement&&event.target.id==='friend-username'&&event.key==='Escape'&&event.target.getAttribute('aria-expanded')==='true'){friendEscapeHandled=true;event.target.onkeydown?.(event);event.stopPropagation();return;}
      if(event.key==='Escape'&&this.isGameMenuOpen()){
        if(this.gachaBusy){if(this.gachaAnimating)this.gachaSkip?.();event.stopPropagation();return;}
        document.querySelector<HTMLElement>('#account-modal')!.hidden=true;
        document.querySelector<HTMLElement>('#shop-panel')!.hidden=true;this.activePanel=null;
        this.stopLeaderboard?.();this.stopLeaderboard=undefined;
        (document.activeElement as HTMLElement|null)?.blur();event.stopPropagation();return;
      }
      if(isEditing(event.target)||isEditing(document.activeElement)){
        // Enter on the quantity keyboard finalizes the edit, never buys.
        if(event.type==='keydown'&&event.key==='Enter'&&event.target instanceof HTMLInputElement&&event.target.id==='shop-buy-number'){
          event.preventDefault();event.target.blur();
        }
        if(event.type==='keydown'&&event.target instanceof HTMLInputElement&&event.target.id==='friend-username')event.target.onkeydown?.(event);
        resetKeyboard();event.stopPropagation();return;
      }
      if(event.type!=='keydown'||event.repeat||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||
        !this.farmReady||this.coopActBusy||this.observingId||this.staffVisit||this.staffWalkTransition||this.isGameMenuOpen())return;
      if(event.code==='Slash'){event.preventDefault();this.chat.focus();return;}
      if(event.code==='KeyE'){if(this.nearFashionCrate()){event.preventDefault();this.tryOpenFashionCrate();}else this.fishWithKey();return;}
      if(event.code==='KeyG'){event.preventDefault();this.showLeaderboard();return;}
      const mode=event.code==='KeyT'?'inventory':event.code==='KeyB'?'shop':null;
      if(mode){event.preventDefault();this.openPanel(mode);}
    };
    const syncKeyboardFocus = ():void => {
      resetKeyboard();
      if(this.input?.keyboard?.manager){this.input.keyboard.enabled=true;this.input.keyboard.manager.preventDefault=false;}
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
    this.bindTouchControls();this.bindCanvasGestures();
    this.cameras.main.setBounds(0,MAP_VISUAL_TOP,MAP_WIDTH,MAP_VISUAL_HEIGHT);
    this.resizeCamera(this.scale.gameSize);
    this.cameras.main.startFollow(this.player,true,.08,.08);
    this.scale.on('resize',this.resizeCamera,this);
    this.input.on('wheel',(_p:unknown,_o:unknown,_dx:number,dy:number)=>this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom-dy*.001,this.minimumZoom(),1.8)));
    const retry=document.querySelector<HTMLButtonElement>('#farm-load-retry')!;
    retry.onclick=()=>void this.initializeFarm();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{retry.onclick=null;this.farmBootAbort?.abort();document.querySelector<HTMLElement>('#farm-load-status')!.hidden=true;});
    void this.initializeFarm();
  }

  private async initializeFarm():Promise<void>{
    if(!supabase){this.farmReady=true;return;}
    if(this.farmLoading||this.farmReady)return;
    this.farmLoading=true;
    const status=document.querySelector<HTMLElement>('#farm-load-status')!,message=document.querySelector<HTMLElement>('#farm-load-message')!,retry=document.querySelector<HTMLButtonElement>('#farm-load-retry')!;
    status.hidden=false;retry.hidden=true;message.textContent='กำลังโหลดฟาร์มของคุณ…';
    const boot=new AbortController();this.farmBootAbort=boot;
    const deadline=<T>(request:Promise<T>,controller?:AbortController):Promise<T>=>{
      let timer:number|undefined;
      return Promise.race([request,new Promise<never>((_,reject)=>{
        timer=window.setTimeout(()=>{controller?.abort();reject(Error('การเชื่อมต่อใช้เวลานานเกินไป'));},15000);
      })]).finally(()=>window.clearTimeout(timer));
    };
    let saved:FarmSnapshot|null;
    try{
      saved=await deadline(this.repository.load());
      if(boot.signal.aborted||!this.socialAlive)return;
      if(saved){this.restore(saved);this.authStatus.textContent='โหลดฟาร์มที่บันทึกไว้แล้ว';}
      else{
        this.firstFarmPending=true;
        message.textContent='กำลังสร้างฟาร์มใหม่ของคุณ…';
        // The first-world source is server-side insert-only; a duplicate/lost
        // reply can never overwrite a farm already created by another tab.
        const creation=new AbortController();boot.signal.addEventListener('abort',()=>creation.abort(),{once:true});
        await deadline(this.repository.save(this.snapshot(),'initial-farm',creation.signal),creation);
        if(boot.signal.aborted||!this.socialAlive)return;
        const canonical=await deadline(this.repository.load());
        if(boot.signal.aborted||!this.socialAlive)return;
        if(!canonical)throw Error('ยังไม่ได้รับการยืนยันฟาร์มใหม่');
        this.restore(canonical);
        this.authStatus.textContent='สร้างฟาร์มใหม่และบันทึกแล้ว';
      }
      this.farmReady=true;
      this.initSeedGift();
      if(this.accountId)initFarmTutorial(this.accountId,this.firstFarmPending||!saved,tool=>this.tutorialPlotGuide(tool));
      else void supabase.auth.getSession().then(({data})=>{if(this.farmReady&&this.sys.isActive()&&data.session)initFarmTutorial(data.session.user.id,this.firstFarmPending||!saved,tool=>this.tutorialPlotGuide(tool));}).catch(()=>{});
      void this.loadOutfit().catch(console.error);
      status.hidden=true;
      const room=await this.repository.ownRoom().then(value=>{this.coopRoomKnown=true;return value;}).catch(()=>{this.coopRoomKnown=false;return null;});
      if(boot.signal.aborted||!this.socialAlive)return;
      if(room&&!this.coopOwner)await this.connectCoop(room,false);
      else void this.refreshPlotQuota();
      this.syncCoopUi();
      this.scheduleAutoSave();
    }catch(error){
      if(boot.signal.aborted||!this.socialAlive)return;
      this.authStatus.textContent=error instanceof Error?`โหลดฟาร์มไม่สำเร็จ · ${error.message}`:'โหลดฟาร์มไม่สำเร็จ';
      if(!this.farmReady){status.hidden=false;message.textContent='โหลดฟาร์มไม่สำเร็จ ข้อมูลเดิมยังไม่ถูกเขียนทับ';retry.hidden=false;}
      // Keep the default state from being written over a real save if loading failed.
    }finally{if(this.farmBootAbort===boot){this.farmBootAbort=undefined;this.farmLoading=false;}}
  }

  /** Desktop presses begin existing drag/farm interactions immediately; touch
   * calls the same interaction only after the recognizer classifies a short tap. */
  private worldPress(point:Pick<Phaser.Input.Pointer,'x'|'y'>,mouse?:Phaser.Input.Pointer):void{
    if(this.seedGiftPreparing||this.seedGiftLocked||this.isGameMenuOpen())return;
    const p=this.cameras.main.getWorldPoint(point.x,point.y);
    if(this.fashionCrateContains(p.x,p.y)){this.tryOpenFashionCrate();return;}
    if(this.staff){const target=this.staffTargetAt(p.x,p.y);if(target){void this.openStaffPanel(target);return;}}
    if(this.observingId||this.staffVisit||this.staffWalkTransition)return;
    if(this.houseBlocker&&Phaser.Geom.Rectangle.Contains(
      new Phaser.Geom.Rectangle(this.houseBlocker.x,this.houseBlocker.y-16,this.houseBlocker.width,132),p.x,p.y)){
      if(this.farmReady&&!this.coopGuest)void this.openHousePanel();return;
    }
    const tile=plotAddress(p.x,p.y),tool=this.farm.activeTool;
    if(mouse?.leftButtonDown()&&['hoe','seed','water','harvest','feed'].includes(tool)&&this.farmReady&&(tool!=='seed'||this.isCropTile(tile.x,tile.y))){
      this.cropDrag={id:mouse.id,x:p.x,y:p.y,tool,seed:this.farm.selectedSeedId,seen:new Set()};this.extendCropDrag(mouse);return;
    }
    if(!mouse)this.updateHoveredCrop(point);
    void this.useTool(point);
  }

  private canvasPoint(point:TouchPoint):TouchPoint{
    const rect=this.game.canvas.getBoundingClientRect();
    return{x:(point.x-rect.left)*this.scale.gameSize.width/rect.width,y:(point.y-rect.top)*this.scale.gameSize.height/rect.height};
  }
  private resumeMobileFollow():void{
    if(!this.mobileCameraDetached)return;
    this.mobileCameraDetached=false;this.pinchAnchor=undefined;
    if(!this.observingId)this.cameras.main.startFollow(this.player,true,.08,.08);
  }
  private bindCanvasGestures():void{
    this.canvasGestures?.destroy();
    this.canvasGestures=new CanvasTouchGestures(this.game.canvas,{
      enabled:()=>this.farmReady&&!this.isGameMenuOpen()&&!this.observingId&&!this.chat.isTyping()&&!this.seedGiftLocked&&!this.seedGiftPreparing&&
        !document.querySelector<HTMLElement>('#seed-gift-popup:not([hidden]),#farm-actions[data-mobile-open=true]'),
      axes:axes=>{this.gestureAxes=axes;if(axes.x||axes.y){this.cropDrag=null;this.resumeMobileFollow();}},
      tap:point=>this.worldPress(this.canvasPoint(point)),
      pinchStart:mid=>{
        this.cropDrag=null;this.touchPointers.clear();this.touchAxes={x:0,y:0};
        document.querySelectorAll('#touch-controls .pressed').forEach(el=>el.classList.remove('pressed'));
        const camera=this.cameras.main,p=this.canvasPoint(mid);
        this.pinchAnchor={world:camera.getWorldPoint(p.x,p.y),zoom:camera.zoom};
        camera.stopFollow();this.mobileCameraDetached=true;
      },
      pinch:(mid,scale)=>{
        if(!this.pinchAnchor||!Number.isFinite(scale)||scale<=0)return;
        const camera=this.cameras.main,p=this.canvasPoint(mid),anchor=this.pinchAnchor;
        const zoom=Phaser.Math.Clamp(anchor.zoom*scale,this.minimumZoom(),1.8);
        camera.setZoom(zoom);
        // Keep the world point beneath the initial midpoint underneath the
        // moving midpoint, clamped by the existing map bounds.
        camera.centerOn(anchor.world.x-(p.x-camera.width/2)/zoom,anchor.world.y-(p.y-camera.height/2)/zoom);
      },
      longPressTarget:point=>this.giftPeerAt(point.x,point.y),
      longPress:id=>{if(this.giftPeerName(id))this.seedGiftUi?.open(id);}
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{
      this.canvasGestures?.destroy();this.canvasGestures=undefined;
      this.gestureAxes={x:0,y:0};this.mobileCameraDetached=false;this.pinchAnchor=undefined;
    });
  }

  private resizeCamera(size:Phaser.Structs.Size):void {
    this.canvasGestures?.cancel();this.resumeMobileFollow();
    const camera=this.cameras.main,minimum=Math.max(size.width/MAP_WIDTH,size.height/MAP_VISUAL_HEIGHT);
    camera.setZoom(Phaser.Math.Clamp(camera.zoom||minimum,minimum,1.8));
    camera.centerOn(Phaser.Math.Clamp(camera.midPoint.x,0,MAP_WIDTH),Phaser.Math.Clamp(camera.midPoint.y,MAP_VISUAL_TOP,MAP_HEIGHT));
  }
  private minimumZoom():number{return Math.max(this.scale.gameSize.width/MAP_WIDTH,this.scale.gameSize.height/MAP_VISUAL_HEIGHT);}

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
    const clear=()=>{this.touchPointers.clear();this.touchAxes={x:0,y:0};controls.querySelectorAll('.pressed').forEach(button=>button.classList.remove('pressed'));};
    for(const event of ['blur','resize','orientationchange','pagehide'] as const)window.addEventListener(event,clear,{signal:controller.signal});
    document.addEventListener('visibilitychange',clear,{signal:controller.signal});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{controller.abort();this.touchPointers.clear();this.touchAxes={x:0,y:0};});
  }

  private bindAuthUi():void {
    const run=async(action:()=>Promise<void>)=>{this.authStatus.textContent='กำลังทำรายการ…';try{await action();}catch(error){this.authStatus.textContent=error instanceof Error?error.message:'เกิดข้อผิดพลาด';}};
    const saveButton=document.querySelector<HTMLButtonElement>('#auth-save')!,loadButton=document.querySelector<HTMLButtonElement>('#auth-load')!,logoutButton=document.querySelector<HTMLButtonElement>('#auth-logout')!;
    const cloudButtons=[saveButton,loadButton,logoutButton];
    const accountAction=async(title:string,action:()=>Promise<void>)=>{
      if(this.cloudActionBusy||this.coopActBusy||!this.farmReady)return;
      this.cloudActionBusy=true;this.syncCloudUi();
      try{this.authStatus.textContent='กำลังทำรายการ…';await action();if(this.socialAlive)this.showAccountFeedback(title,this.authStatus.textContent??'เสร็จเรียบร้อย','success');}
      catch(error){if(this.socialAlive){this.authStatus.textContent=error instanceof Error?error.message:'ทำรายการไม่สำเร็จ กรุณาลองใหม่';this.showAccountFeedback('ทำรายการไม่สำเร็จ',this.authStatus.textContent,'error');}}
      finally{this.cloudActionBusy=false;if(this.socialAlive)this.syncCloudUi();}
    };
    logoutButton.onclick=()=>void accountAction('ออกจากระบบแล้ว',async()=>{
      if(this.coopGuest)throw Error('กลับฟาร์มตัวเองก่อนออกจากระบบ');
      await this.flushAutoSave();if(this.saveDirty)throw Error('บันทึกฟาร์มไม่สำเร็จ จึงยังออกจากระบบไม่ได้');
      this.miniFarm?.close();await this.repository.signOut();this.authStatus.textContent='ออกจากระบบแล้ว';
    });
    saveButton.onclick=()=>void accountAction('บันทึกฟาร์มเรียบร้อย',async()=>{
      this.scheduleAutoSave();await this.flushAutoSave();if(this.saveDirty)throw Error('บันทึกไม่สำเร็จ');this.authStatus.textContent='บันทึกข้อมูลล่าสุดแล้ว';
    });
    loadButton.onclick=()=>void accountAction('โหลดฟาร์มเรียบร้อย',async()=>{
      if(this.coopGuest)throw Error('กลับฟาร์มตัวเองก่อนโหลดข้อมูล');
      await this.flushAutoSave();if(this.saveDirty)throw Error('บันทึกความคืบหน้าก่อนโหลดไม่สำเร็จ');
      const snapshot=await this.repository.load();if(!snapshot)throw Error('ยังไม่มีข้อมูลฟาร์มบนบัญชีนี้');
      this.restore(snapshot);this.authStatus.textContent='โหลดข้อมูลฟาร์มล่าสุดแล้ว';
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>cloudButtons.forEach(button=>button.onclick=null));
    const friendButton=document.querySelector<HTMLButtonElement>('#friend-request')!;
    const friendInput=document.querySelector<HTMLInputElement>('#friend-username')!;
    const autocomplete=bindFriendAutocomplete(friendInput,(query,signal)=>this.repository.searchFriendUsernames(query,signal));
    let friendUiAlive=true;
    const feedback=(title:string,detail:string,kind:'success'|'info'|'error')=>{
      if(friendUiAlive)this.showAccountFeedback(title,detail,kind);
    };
    const sendFriend=async()=>{
      if(friendButton.disabled||!friendUiAlive)return;
      const value=friendInput.value.trim();
      if(!value){feedback('กรอกชื่อเพื่อนก่อน','ระบุ Username ของเพื่อนที่ต้องการเพิ่ม','error');return;}
      autocomplete.clear();friendButton.disabled=true;
      friendButton.textContent='กำลังส่ง…';
      feedback('กำลังส่งคำขอ…','กรุณารอสักครู่','info');
      try{
        const result=await this.repository.requestFriend(value);
        if(!friendUiAlive)return;
        if(result.status==='sent')feedback('ส่งคำขอเป็นเพื่อนแล้ว',`รอ ${result.username} ตอบรับคำขอของคุณ`,'success');
        else if(result.status==='pending')feedback('ส่งคำขอไปแล้ว',`กำลังรอ ${result.username} ตอบรับ ไม่ต้องส่งซ้ำ`,'info');
        else if(result.status==='accepted')feedback('เป็นเพื่อนกันแล้ว',`คุณกับ ${result.username} เป็นเพื่อนกันอยู่แล้ว`,'info');
        else feedback('มีคำขอจากเพื่อนคนนี้',`กดรับคำขอของ ${result.username} ในรายชื่อด้านล่าง`,'info');
        this.queueFriendRefresh();
        if(friendInput.value.trim()===value)friendInput.value='';
      }catch(error){
        const detail=error instanceof Error?error.message:'ไม่สามารถเชื่อมต่อระบบเพื่อนได้ กรุณาลองใหม่';
        feedback('เพิ่มเพื่อนไม่สำเร็จ',detail,'error');
      }finally{if(friendUiAlive){friendButton.disabled=false;friendButton.textContent='ส่งคำขอ';}}
    };
    friendButton.disabled=false;
    friendButton.textContent='ส่งคำขอ';
    friendButton.onclick=()=>void sendFriend();

    document.querySelector<HTMLButtonElement>('#friend-refresh')!.onclick=()=>void run(async()=>{await this.refreshFriends();});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{friendUiAlive=false;this.socialAlive=false;window.clearTimeout(this.accountFeedbackTimer);document.querySelector<HTMLElement>('#friend-feedback')!.hidden=true;friendButton.onclick=null;autocomplete.destroy();});
    const passwordForm=document.querySelector<HTMLFormElement>('#password-change-form')!;
    const current=document.querySelector<HTMLInputElement>('#current-password')!,next=document.querySelector<HTMLInputElement>('#new-password')!,confirm=document.querySelector<HTMLInputElement>('#confirm-password')!;
    const passwordFields=[current,next,confirm],passwordButton=document.querySelector<HTMLButtonElement>('#password-submit')!;
    const match=document.querySelector<HTMLElement>('#password-match')!,result=document.querySelector<HTMLElement>('#password-result')!;
    const showButtons=[...passwordForm.querySelectorAll<HTMLButtonElement>('[data-show-password]')];
    const refreshMatch=()=>{const matching=next.value.length>0&&confirm.value===next.value;match.textContent=!confirm.value?'กรอกให้ตรงกับรหัสผ่านใหม่':matching?'✓ รหัสผ่านตรงกัน':'รหัสผ่านยังไม่ตรงกัน';match.dataset.kind=!confirm.value?'neutral':matching?'success':'error';};
    const hidePasswords=()=>{for(const input of passwordFields)input.type='password';for(const button of showButtons){button.textContent='แสดง';button.setAttribute('aria-pressed','false');button.setAttribute('aria-label',(button.getAttribute('aria-label')??'แสดงรหัสผ่าน').replace(/^ซ่อน/,'แสดง'));}};
    const clearPasswords=()=>{passwordForm.reset();hidePasswords();result.hidden=true;refreshMatch();};
    let passwordPending=false;
    const passwordModal=document.querySelector<HTMLElement>('#account-modal')!;
    const passwordEvents=new AbortController();
    const passwordHidden=new MutationObserver(()=>{if(passwordModal.hidden&&!passwordPending)clearPasswords();});
    passwordHidden.observe(passwordModal,{attributes:true,attributeFilter:['hidden']});
    passwordModal.addEventListener('accounttabchange',event=>{if((event as CustomEvent<string>).detail!=='security'&&!passwordPending)clearPasswords();},{signal:passwordEvents.signal});
    for(const input of [next,confirm])input.addEventListener('input',refreshMatch,{signal:passwordEvents.signal});
    for(const button of showButtons)button.onclick=()=>{const input=document.querySelector<HTMLInputElement>('#'+button.dataset.showPassword)!;const visible=input.type==='password';input.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.textContent=visible?'ซ่อน':'แสดง';button.setAttribute('aria-label',(button.getAttribute('aria-label')??'แสดงรหัสผ่าน').replace(/^(แสดง|ซ่อน)/,visible?'ซ่อน':'แสดง'));};
    const passwordResult=(message:string,kind:'info'|'success'|'error')=>{result.textContent=message;result.dataset.kind=kind;result.hidden=false;};
    passwordForm.onsubmit=async event=>{
      event.preventDefault();if(passwordPending)return;
      if(next.value!==confirm.value){passwordResult('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน','error');return;}
      if(next.value===current.value){passwordResult('รหัสผ่านใหม่ต้องแตกต่างจากรหัสเดิม','error');return;}
      passwordPending=true;passwordButton.disabled=true;passwordButton.textContent='กำลังเปลี่ยนรหัสผ่าน…';passwordFields.forEach(input=>input.disabled=true);showButtons.forEach(button=>button.disabled=true);
      passwordResult('กำลังยืนยันและบันทึกรหัสผ่านใหม่…','info');
      try{
        await this.repository.changePassword(current.value,next.value);
        clearPasswords();if(this.socialAlive){passwordResult('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว','success');this.showAccountFeedback('เปลี่ยนรหัสผ่านสำเร็จ','ใช้รหัสผ่านใหม่ในการเข้าสู่ระบบครั้งถัดไป','success');}
      }catch(error){if(this.socialAlive){const detail=String((error as {message?:string}|null)?.message??'');const message=/(invalid|incorrect).*current.*password|current.*password.*(invalid|incorrect)|invalid login credentials/i.test(detail)?'รหัสผ่านปัจจุบันไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง':'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองใหม่';passwordResult(message,'error');}}
      finally{
        passwordPending=false;passwordButton.disabled=false;passwordButton.textContent='ยืนยันการเปลี่ยนรหัสผ่าน';passwordFields.forEach(input=>input.disabled=false);showButtons.forEach(button=>button.disabled=false);hidePasswords();
        if(passwordModal.hidden||passwordModal.querySelector<HTMLElement>('.account-layout')?.dataset.activeTab!=='security')clearPasswords();
      }
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{passwordEvents.abort();passwordHidden.disconnect();passwordForm.onsubmit=null;showButtons.forEach(button=>button.onclick=null);clearPasswords();});
    if(!supabase){this.authStatus.textContent='ยังไม่ได้ตั้งค่า Supabase';return;}
    void supabase.auth.getSession().then(({data})=>{this.authStatus.textContent=data.session?'เข้าสู่ระบบแล้ว':'เข้าสู่ระบบเพื่อใช้ Cloud Save';});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{this.authStatus.textContent=session?'เข้าสู่ระบบแล้ว':'ออกจากระบบแล้ว';if(!session)this.miniFarm?.close();});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>subscription.unsubscribe());
  }
  private bindAccountModal():void{
    setupAccountTabs();
    const modal=document.querySelector<HTMLElement>('#account-modal')!;
    const tabs=new AbortController();
    modal.addEventListener('accounttabchange',event=>{
      const tab=(event as CustomEvent<string>).detail;
      if(tab==='account'&&!modal.hidden)this.syncCloudUi();
      if(tab==='friends'&&!modal.hidden)void this.refreshFriends().catch(console.error);
      if(tab==='coop'&&!modal.hidden){this.syncCoopUi();if(!this.coopRoomKnown&&!this.coopGuest&&!this.coopUiBusy)void this.refreshCoopState();}
    },{signal:tabs.signal});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>tabs.abort());
    document.querySelector<HTMLButtonElement>('#account-close')!.onclick=()=>{modal.hidden=true;};
    modal.addEventListener('click',event=>{if(event.target===modal)modal.hidden=true;});
    this.input.keyboard?.on('keydown-ESC',()=>{if(!modal.hidden)modal.hidden=true;});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>modal.hidden=true);
  }
  // Wait for exactly the channels this scene owned to finish leaving before
  // a same-tab login can reuse their topic names. No extra subscription.
  private removeSceneChannel(channel:ReturnType<NonNullable<typeof supabase>['channel']>):void{
    if(!supabase)return;
    const pending=supabase.removeChannel(channel).catch(console.error);
    this.channelRemovals.add(pending);
    void pending.finally(()=>this.channelRemovals.delete(pending));
  }
  async awaitChannelCleanup():Promise<void>{
    await Promise.allSettled([...this.channelRemovals]);
  }
  private bindRealtime():void{
    if(!supabase)return;
    type SettingPart='sales'|'upgrade'|'crops'|'levels'|'hoes'|'animals';
    const allCatalog:SettingPart[]=['crops','levels','hoes','animals'];
    // An event invalidates only its affected domain. Coalesce bursts; keep
    // initial/reconnect snapshots so changes during a disconnect are not lost.
    const settings=new DirtyBatch<SettingPart>(async(parts,isClosed)=>{
      const updated=new Set<SettingPart>();
      await Promise.all(parts.map(async(part)=>{
        try{
          if(part==='sales'){
            const value=await readSales();if(isClosed())return;this.saleSettings=value;
          }else if(part==='upgrade'){
            const value=await this.repository.upgradePrices();if(isClosed())return;this.upgradePriceCatalog=value;
          }else if(part==='crops'){
            const value=await this.repository.cropCatalog();if(isClosed())return;this.farm.catalog=value;
          }else if(part==='levels'){
            const value=await this.repository.cropLevelCatalog();if(isClosed())return;this.farm.levelCatalog=value;
          }else if(part==='hoes'){
            const value=await this.repository.hoePrices();if(isClosed())return;this.hoePrices=value;
          }else{
            const value=await this.repository.animalSettings();if(isClosed())return;
            this.management.animalSettings=value;this.animalPrices={chicken:value.chicken.price,pig:value.pig.price,cow:value.cow.price};
          }
          updated.add(part);
        }catch(error){console.error('Could not apply live game settings.',error);}
      }));
      if(isClosed()||!updated.size)return;
      const catalogChanged=allCatalog.some(part=>updated.has(part));
      if(catalogChanged){
        this.refreshHud();for(const plot of this.farm.plots.values())if(plot.plantedAt!==null)this.drawPlot(plot.col,plot.row);
      }
      // Preserve the user's active tab instead of resetting it when prices change.
      if(this.activePanel==='shop'&&(catalogChanged||updated.has('sales')||(updated.has('upgrade')&&this.shopTab==='tools')))
        this.openPanel('shop',this.shopTab);
      if(this.activePanel==='gacha'&&(updated.has('upgrade')||updated.has('sales')))this.openPanel('gacha');
      if(updated.has('upgrade')||updated.has('sales'))this.houseMenuRender?.();
      if(this.activePanel==='market'&&(catalogChanged||updated.has('sales')))this.openPanel('market');
      if(this.activePanel==='factory'&&catalogChanged)this.openPanel('factory');
    });
    this.requestGachaCatalog=()=>settings.request('sales','upgrade');
    settings.request('sales','upgrade',...allCatalog);
    const salesChannel=supabase.channel('softfarm-sales')
      .on('postgres_changes',{event:'*',schema:'public',table:'item_sale_settings'},()=>settings.request('sales'))
      .on('postgres_changes',{event:'*',schema:'public',table:'farm_upgrade_settings'},()=>settings.request('upgrade'))
      .subscribe(state=>{if(state==='SUBSCRIBED')settings.request('sales','upgrade');});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{this.requestGachaCatalog=undefined;settings.close();this.removeSceneChannel(salesChannel);});
    this.catalogChannel=supabase.channel('softfarm-crop-settings')
      .on('postgres_changes',{event:'*',schema:'public',table:'crop_settings'},()=>settings.request('crops'))
      .on('postgres_changes',{event:'*',schema:'public',table:'crop_level_settings'},()=>settings.request('levels'))
      .on('postgres_changes',{event:'*',schema:'public',table:'hoe_settings'},()=>settings.request('hoes'))
      .on('postgres_changes',{event:'*',schema:'public',table:'animal_settings'},()=>settings.request('animals'))
      .subscribe(state=>{if(state==='SUBSCRIBED')settings.request(...allCatalog);});
    void supabase.auth.getUser().then(({data})=>{
      if(!this.socialAlive||!data.user||!supabase)return;const ownerId=data.user.id;this.accountId=ownerId;
      // Player login usernames are already encoded in this app's verified,
      // synthetic auth email. Never expose any other email/local-part.
      const signedName=data.user.email?.match(/^([a-z0-9_]{3,20})@accounts\.softfarm\.invalid$/i)?.[1];
      if(signedName){this.ownFarmUsername=signedName;this.refreshHouseSign();}
      for(const plot of this.farm.plots.values())this.drawPlot(plot.col,plot.row);
      this.friendChannel=supabase.channel('friends-'+ownerId)
        .on('postgres_changes',{event:'*',schema:'public',table:'friend_requests',filter:'recipient_id=eq.'+ownerId},payload=>{this.queueFriendRefresh();void this.handleSocialNotice(payload.eventType,payload.new,ownerId);})
        .on('postgres_changes',{event:'*',schema:'public',table:'friend_requests',filter:'sender_id=eq.'+ownerId},payload=>{this.queueFriendRefresh();void this.handleSocialNotice(payload.eventType,payload.new,ownerId);}).subscribe();
      this.farmChannel=supabase.channel(`softfarm-${ownerId}`).on('postgres_changes',{event:'UPDATE',schema:'public',table:'farms',filter:`owner_id=eq.${ownerId}`},payload=>{
        const snapshot=(payload.new as {snapshot?:FarmSnapshot & {saveSource?:string}}).snapshot;if(!this.farmReady||!snapshot)return;
        if(snapshot.resetToken!==this.resetToken){this.miniFarm?.close();this.farmReady=false;this.saveDirty=false;window.location.reload();return;}
        const viewingHome=!this.coopGuest&&!this.observingId&&!this.staffVisit&&!this.staffWalkTransition;
        const revision=this.plotRevisionOf(snapshot.plotRevision);
        if(viewingHome&&revision<this.mapRevision)return;
        if(snapshot.saveSource===this.saveSource){if(viewingHome)this.mapRevision=Math.max(this.mapRevision,revision);return;}
        if(this.farmSaveConflict||this.applyAdminUpdate(snapshot)||this.coopGuest||this.observingId||this.staffVisit||this.staffWalkTransition)return;
        if(snapshot.saveSource==='coop'){
          // An old room event must not overwrite unsaved solo actions after leaving co-op.
          if(!this.coopOwner&&(this.saveDirty||this.savePromise||revision<=this.mapRevision))return;
          this.applySharedPlots(snapshot.plots,revision);return;
        }
        if(this.saveDirty||this.savePromise||this.coopActBusy)return;
        // Remote saves must never move the local player back to an older position.
        try{this.restore({...snapshot,player:{...this.position}});this.authStatus.textContent='ได้รับข้อมูลฟาร์มล่าสุดจากบัญชีแล้ว';}catch(error){console.error('Could not apply live farm snapshot.',error);}
      }).subscribe(status=>{
        if(status==="SUBSCRIBED"&&this.farmReady)void this.repository.load().then(snapshot=>{
          if(snapshot&&snapshot.resetToken===this.resetToken)this.applyAdminUpdate(snapshot);
        }).catch(console.error);
      });
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{if(this.friendChannel)this.removeSceneChannel(this.friendChannel);window.clearTimeout(this.friendRefreshTimer);if(this.catalogChannel)this.removeSceneChannel(this.catalogChannel);if(this.farmChannel)this.removeSceneChannel(this.farmChannel);if(this.saveTimer!==undefined)window.clearTimeout(this.saveTimer);void this.flushAutoSave();});
  }
  private scheduleAutoSave(delay=800):void{
    if(!supabase||!this.farmReady||this.coopActBusy||this.observingId||this.staffVisit)return;
    this.saveDirty=true;
    // Keep a bounded first deadline. Movement alone saves at most every 5s;
    // real gameplay changes can pull that deadline forward to 800ms.
    const deadline=Date.now()+delay;
    if(this.saveTimer!==undefined&&this.saveDeadline<=deadline)return;
    if(this.saveTimer!==undefined)window.clearTimeout(this.saveTimer);
    this.saveDeadline=deadline;
    this.saveTimer=window.setTimeout(()=>{this.saveTimer=undefined;void this.flushAutoSave();},delay);
  }
  private async flushAutoSave():Promise<void>{
    if(!supabase||!this.farmReady||this.coopActBusy||this.observingId||this.staffVisit)return;
    if(this.savePromise){await this.savePromise;if(this.saveDirty)await this.flushAutoSave();return;}
    if(!this.saveDirty)return;
    this.saveDirty=false;
    this.savePromise=(async()=>{
      try{await this.repository.save(this.personalSnapshot(),this.saveSource);if(this.authStatus)this.authStatus.textContent='บันทึกอัตโนมัติแล้ว';}
      catch(error){
        this.saveDirty=true;
        const message=String((error as Error).message??error);
        if(message.includes('Seed gift update pending')){this.requireFreshFarmState('ข้อมูลส่งเมล็ดบนเซิร์ฟเวอร์เปลี่ยนแล้ว กรุณาโหลดเกมใหม่');return;}
        if(message.includes('Pen state changed')){
          this.requireFreshFarmState();return;
        }
        if(message.includes('Plot quota exceeded')||message.includes('Plot ownership changed')){
          this.requireFreshFarmState('โควตารวมหรือข้อมูลแปลงเปลี่ยนบนเซิร์ฟเวอร์ กรุณาโหลดเกมใหม่เพื่อป้องกันเซฟทับ');return;
        }
        if(message.includes('Admin update pending')){
          const latest=await this.repository.load().catch(()=>null);
          if(latest){
            if(latest.resetToken!==this.resetToken){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
            this.applyAdminUpdate(latest);
          }
        }
        if(this.farmReady&&this.authStatus)this.authStatus.textContent='กำลังลองบันทึกฟาร์มอีกครั้ง';
      }
    })();
    await this.savePromise;this.savePromise=undefined;
    if(this.farmReady&&this.saveDirty&&this.saveTimer===undefined)this.scheduleAutoSave(1500);
  }
  private isGameMenuOpen():boolean {
    return this.farmSaveConflict || this.staffWalkTransition || !document.querySelector<HTMLElement>('#account-modal')!.hidden ||
      !document.querySelector<HTMLElement>('#shop-panel')!.hidden;
  }
  private openAccountPanel():void{
    const modal=document.querySelector<HTMLElement>('#account-modal')!;modal.hidden=false;
    document.querySelector<HTMLButtonElement>('#account-close')!.focus();
    void this.refreshAccountDetails();this.syncCoopUi();this.syncCloudUi();
    const tab=modal.querySelector<HTMLElement>('.account-layout')?.dataset.activeTab;
    if(tab==='friends')void this.refreshFriends().catch(console.error);
    if(tab==='coop'&&!this.coopRoomKnown&&!this.coopGuest&&!this.coopUiBusy)void this.refreshCoopState();
  }
  private syncCloudUi():void{
    const guestNote=document.querySelector<HTMLElement>('#cloud-guest-note')!;
    guestNote.hidden=!this.coopGuest;
    (document.getElementById('auth-save') as HTMLButtonElement).disabled=this.cloudActionBusy;
    for(const id of ['auth-load','auth-logout']){const button=document.getElementById(id) as HTMLButtonElement;button.disabled=this.coopGuest||this.cloudActionBusy;button.title=this.coopGuest?'กลับฟาร์มตัวเองก่อน':'';}
  }
  private showAccountFeedback(title:string,detail:string,kind:'success'|'info'|'error'):void{
    if(!this.socialAlive)return;
    const feedback=document.querySelector<HTMLElement>('#friend-feedback')!;
    window.clearTimeout(this.accountFeedbackTimer);feedback.dataset.kind=kind;
    feedback.querySelector('strong')!.textContent=title;feedback.querySelector('span')!.textContent=detail;
    feedback.hidden=false;
    this.accountFeedbackTimer=window.setTimeout(()=>{feedback.hidden=true;},5000);
  }
  private syncCoopUi():void{
    const toggle=document.querySelector<HTMLButtonElement>('#coop-toggle')!;
    const leave=document.querySelector<HTMLButtonElement>('#coop-leave')!;
    const retry=document.querySelector<HTMLButtonElement>('#coop-retry')!;
    const title=document.querySelector<HTMLElement>('#coop-state-title')!;
    const detail=document.querySelector<HTMLElement>('#coop-state-detail')!;
    const status=document.querySelector<HTMLElement>('.coop-status-card')!;
    const label=document.querySelector<HTMLElement>('#coop-toggle-label')!;
    const help=document.querySelector<HTMLElement>('#coop-toggle-help')!;
    const open=!!this.coopOwner&&!this.coopGuest;
    const known=this.coopRoomKnown;
    toggle.hidden=this.coopGuest;leave.hidden=!this.coopGuest;
    retry.hidden=known||this.coopGuest||this.coopUiBusy;
    toggle.disabled=this.coopUiBusy||!known||!this.farmReady;
    leave.disabled=this.coopUiBusy||!this.farmReady;
    toggle.setAttribute('aria-checked',String(open));
    toggle.dataset.state=open?'open':'closed';
    status.dataset.state=this.coopGuest?'guest':!known?'loading':open?'open':'closed';
    title.textContent=this.coopGuest?'อยู่ฟาร์มเพื่อน':!known?'ยังไม่ทราบสถานะฟาร์ม':open?'ฟาร์มเปิดอยู่':'ฟาร์มปิดอยู่';
    detail.textContent=this.coopGuest?(this.coopGuestName?'กำลังเล่นที่ฟาร์มของ '+this.coopGuestName:'กำลังอยู่ที่ฟาร์มเพื่อน'):!known?'ตรวจสอบสถานะจากเซิร์ฟเวอร์ก่อนเปลี่ยนการตั้งค่า':open?'เพื่อนที่ตอบรับแล้วสามารถเข้ามาเล่นด้วยได้':'เพื่อนยังไม่สามารถเข้ามาเล่นในฟาร์มนี้ได้';
    label.textContent=this.coopUiBusy?'กำลังดำเนินการ…':!known?'รอตรวจสอบสถานะ':open?'เปิดฟาร์มแล้ว':'ปิดฟาร์มอยู่';
    help.textContent=!known?'ตรวจสอบสถานะก่อน':open?'กดเพื่อปิดฟาร์ม':'กดเพื่อเปิดฟาร์มให้เพื่อน';
    leave.textContent=this.coopUiBusy?'กำลังกลับฟาร์ม…':'← กลับฟาร์มของฉัน';
  }
  private async refreshCoopState():Promise<void>{
    if(this.coopUiBusy||this.coopGuest||!this.farmReady)return;
    this.coopUiBusy=true;this.syncCoopUi();
    try{
      const room=await this.repository.ownRoom();
      if(!this.socialAlive)return;
      if(room&&this.coopOwner!==room)await this.connectCoop(room,false);
      if(!room&&this.coopOwner)await this.disconnectCoop();
      this.coopRoomKnown=true;
    }catch{this.coopRoomKnown=false;this.showAccountFeedback('ตรวจสอบสถานะไม่สำเร็จ','ลองตรวจสอบสถานะอีกครั้ง','error');}
    finally{this.coopUiBusy=false;if(this.socialAlive)this.syncCoopUi();}
  }
  private coopError(error:unknown):string{
    const message=String((error as {message?:string}|null)?.message??error);
    if(/Room closed|Host offline/i.test(message))return 'ฟาร์มเพื่อนปิดอยู่ ลองอัปเดตรายชื่ออีกครั้ง';
    if(/Room full/i.test(message))return 'ฟาร์มเพื่อนเต็มแล้ว ลองใหม่ภายหลัง';
    if(/Friends only/i.test(message))return 'ต้องตอบรับเป็นเพื่อนกันก่อน';
    return error instanceof Error?error.message:'ดำเนินการไม่สำเร็จ กรุณาลองใหม่';
  }
  private bindCoop():void {
    const blockDuringAction=(event:MouseEvent):void=>{if(this.gachaAnimating&&event.target instanceof HTMLElement&&event.target.closest('[data-gacha-skip]'))return;if((this.coopActBusy||this.seedGiftPreparing)&&event.target instanceof HTMLElement&&event.target.closest('#shop-panel,#account-modal,#farm-actions,.tools')){event.preventDefault();event.stopImmediatePropagation();}};
    document.addEventListener('click',blockDuringAction,true);


    const run=async(fn:()=>Promise<void>,reconcile=false)=>{
      if(this.coopUiBusy||this.coopActBusy||!this.farmReady)return;
      this.coopUiBusy=true;this.syncCoopUi();
      try{await fn();}
      catch(error){this.showAccountFeedback('ดำเนินการ Co-op ไม่สำเร็จ',this.coopError(error),'error');if(reconcile)this.coopRoomKnown=false;}
      finally{this.coopUiBusy=false;if(this.socialAlive)this.syncCoopUi();}
    };
    const toggle=document.querySelector<HTMLButtonElement>('#coop-toggle')!;
    toggle.onclick=()=>void run(async()=>{
      if(this.coopGuest||!this.coopRoomKnown)return;
      await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกฟาร์มไม่สำเร็จ กรุณาลองใหม่');
      if(this.coopOwner){
        await this.repository.closeRoom();await this.disconnectCoop();void this.refreshPlotQuota();
        this.coopRoomKnown=true;this.showAccountFeedback('ปิดฟาร์มแล้ว','เพื่อนไม่สามารถเข้ามาเล่นในฟาร์มได้','success');
      }else{
        const id=await this.repository.openRoom();await this.connectCoop(id,false);
        this.coopRoomKnown=true;this.showAccountFeedback('เปิดฟาร์มแล้ว','เพื่อนที่ตอบรับกันแล้วสามารถเข้ามาได้','success');
      }
    },true);
    document.querySelector<HTMLButtonElement>('#coop-retry')!.onclick=()=>void this.refreshCoopState();
    const leave=()=>void run(async()=>{await this.leaveCoop();this.showAccountFeedback('กลับฟาร์มของคุณแล้ว','สามารถเล่นต่อได้ตามปกติ','success');});
    document.querySelector<HTMLButtonElement>('#coop-leave')!.onclick=leave;
    document.querySelector<HTMLButtonElement>('#coop-return')!.onclick=leave;
    this.syncCoopUi();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{document.removeEventListener('click',blockDuringAction,true);document.body.classList.remove('staff-visiting');if(this.staffVisit)void supabase?.rpc('farm_staff_walk_leave');void this.disconnectCoop();});
  }
  private async joinCoop(id:string,name:string):Promise<void>{
    if(this.coopGuest)throw new Error('ออกจากห้องเดิมก่อน');
    await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกฟาร์มตนเองไม่สำเร็จ');
    const snapshot=await this.repository.joinRoom(id);
    await this.disconnectCoop();this.ownSnapshot=this.snapshot();this.coopGuest=true;
    await this.connectCoop(id,true);this.coopGuestName=name;this.applyGuestSnapshot(snapshot);this.refreshHouseSign();this.syncCoopUi();
    document.querySelector<HTMLElement>('#account-modal')!.hidden=true;
    document.querySelector<HTMLElement>('#coop-location-name')!.textContent='ฟาร์มของ '+name;
    document.querySelector<HTMLElement>('#coop-location')!.hidden=false;
      this.farm.message='เข้าฟาร์มเพื่อนแล้ว · ใช้ทรัพยากรของคุณ';
  }
  private applyGuestSnapshot(snapshot:FarmSnapshot):void{
    if(!this.ownSnapshot||this.plotRevisionOf(snapshot.plotRevision)<this.mapRevision)return;
    const level=Math.max(1,Math.min(10,Math.trunc(snapshot.houseLevel??1)));
    if(level!==this.guestHouseLevel){this.guestHouseLevel=level;this.drawHouse();}
    this.applySharedPlots(snapshot.plots,this.plotRevisionOf(snapshot.plotRevision));
  }
  private personalSnapshot():FarmSnapshot{
    const state=this.snapshot();
    if(this.coopGuest&&this.ownSnapshot){state.plots=this.ownSnapshot.plots;state.plotRevision=this.ownSnapshot.plotRevision;}
    return state;
  }
  private plotRevisionOf(value?:number):number{return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:0;}
  private applySharedPlots(plots:FarmSnapshot['plots'],revision?:number):void{
    if(revision!==undefined){
      if(revision<this.mapRevision)return;
      this.mapRevision=revision;
    }
    const incoming=new Map(plots.filter(p=>Number.isInteger(p.col)&&Number.isInteger(p.row)&&this.isCropTile(p.col,p.row)).map(p=>[`${p.col},${p.row}`,p]));
    for(const [key,old] of this.farm.plots)if(!incoming.has(key)){this.farm.plots.delete(key);this.drawPlot(old.col,old.row);}
    for(const [key,p] of incoming)if(!this.samePlot(this.farm.plots.get(key),p)){
      this.farm.plots.set(key,p as NonNullable<ReturnType<typeof this.farm.get>>);this.drawPlot(p.col,p.row);
    }
    this.refreshHud();
  }
  private samePlot(a:FarmSnapshot['plots'][number]|undefined,b:FarmSnapshot['plots'][number]):boolean{
    // JSONB can reorder object keys; identical tile contents must not be redrawn.
    return !!a&&a.col===b.col&&a.row===b.row&&a.tilled===b.tilled&&a.plantedAt===b.plantedAt&&a.wateredAt===b.wateredAt&&a.cropId===b.cropId&&a.cropLevel===b.cropLevel&&a.plantedBy===b.plantedBy&&a.tilledBy===b.tilledBy&&a.growthRate===b.growthRate;
  }
  private async connectCoop(id:string,guest:boolean):Promise<void>{
    if(!supabase)throw new Error('Supabase unavailable');
    await this.disconnectCoop();if(guest)this.mapRevision=0;this.coopOwner=id;this.coopGuest=guest;if(!guest)this.coopRoomKnown=true;this.coopBonusChecks.burst(Date.now(),30000);this.coopId=await this.repository.userId();
    const account=await this.repository.accountInfo();this.gachaAdminRole=account.isAdmin;this.coopName=account.username;this.ownFarmUsername=this.coopName;this.refreshHouseSign();
    const channel=supabase.channel('coop-'+id);this.coopChannel=channel;
    this.chat.setRoom(true);
    const playerId=this.coopId;
    channel.on('broadcast',{event:'position'},({payload})=>{
      if(this.coopChannel!==channel||!payload||payload.id===this.coopId||typeof payload.id!=='string')return;
      if(payload.hidden===true){this.removeCoopPeer(payload.id);return;}
      if(!Number.isFinite(payload.x)||!Number.isFinite(payload.y))return;
      let sprite=this.peers.get(payload.id);if(!sprite){sprite=this.add.sprite(payload.x,payload.y,'farmer',0).setOrigin(.5,1).setScale(1.5);this.peers.set(payload.id,sprite);}
      const texture=typeof payload.outfit==='string'&&payload.outfit!=='gardener-man'&&Object.hasOwn(OUTFITS,payload.outfit)?payload.outfit:'farmer';
      if(sprite.texture.key!==texture)sprite.setTexture(texture,0).setScale(isDetailedOutfit(texture)?0.75:1.5);
      let label=this.peerLabels.get(payload.id);if(!label){label=this.add.text(0,0,'',{fontSize:'12px',color:'#fff2cb',backgroundColor:'#26392c',padding:{x:4,y:2}}).setOrigin(.5,1);this.peerLabels.set(payload.id,label);}
      label.setText(typeof payload.name==='string'?payload.name.slice(0,20):'ผู้เล่น');
      const previous=this.peerTargets.get(payload.id);
      this.peerTargets.set(payload.id,{x:Phaser.Math.Clamp(payload.x,0,MAP_WIDTH),y:Phaser.Math.Clamp(payload.y,0,MAP_HEIGHT),fishing:payload.fishing===true,fashion:normalizeFashion(payload.fashion,payload.wing,payload.hat===true,false,Object.hasOwn(payload,'fashion'))});
      if(!previous)sprite.setPosition(payload.x,payload.y);
    }).on('broadcast',{event:'field-batch'},({payload})=>{
      if(payload?.id===this.coopId||!['hoe','seed'].includes(payload?.tool)||!Array.isArray(payload?.tiles))return;
      const sprite=this.peers.get(payload.id);if(sprite)this.playActionMotion(sprite);
      for(const tile of payload.tiles.slice(0,12))if(Number.isInteger(tile?.col)&&Number.isInteger(tile?.row)&&this.isCropTile(tile.col,tile.row))this.playToolFx(payload.tool,tile.col,tile.row);
    }).on('broadcast',{event:'action'},({payload})=>{if(payload?.id===this.coopId)return;const sprite=this.peers.get(payload.id);if(sprite)this.playActionMotion(sprite);if(Number.isInteger(payload.col)&&Number.isInteger(payload.row)&&this.isCropTile(payload.col,payload.row))this.playToolFx(payload.tool,payload.col,payload.row);})
      .on('broadcast',{event:'harvest-batch'},({payload})=>{
        if(this.coopChannel!==channel||!payload||payload.id===this.coopId||!Array.isArray(payload.tiles))return;
        const sprite=this.peers.get(payload.id);if(sprite)this.playActionMotion(sprite);
        for(const tile of payload.tiles.slice(0,HARVEST_BATCH_SIZE))
          if(tile&&Number.isInteger(tile.col)&&Number.isInteger(tile.row)&&this.isCropTile(tile.col,tile.row))this.playToolFx('harvest',tile.col,tile.row);
      })
      .on('broadcast',{event:'seed-gift'},({payload})=>{if(this.coopChannel===channel)void this.seedGiftUi?.receiveEvent(payload);})
      .on('broadcast',{event:'chat'},({payload})=>{
        if(this.coopChannel!==channel||typeof payload?.id!=='string'||payload.id===this.coopId)return;
        const sprite=this.peers.get(payload.id);
        if(sprite)this.chat.show(payload.id,sprite,this.peerLabels.get(payload.id)?.text??'ผู้เล่น',payload.message);
      })
      .on('broadcast',{event:'leave'},({payload})=>{
        if(this.coopChannel===channel&&typeof payload?.id==='string'&&!this.hasCoopPresence(channel,payload.id))this.removeCoopPeer(payload.id);
      })
      .on('presence',{event:'sync'},()=>{
        // Presence sync completes before the microtask reads the channel state.
        queueMicrotask(()=>{
          if(this.coopChannel!==channel)return;
          const members=Object.values(channel.presenceState<{playerId?:string}>())
            .flat().filter(p=>typeof p.playerId==='string'&&p.playerId!==playerId);
          this.coopPositionPublisher.setPeerCount(members.length);
          const key=[...new Set(members.map(p=>p.playerId!))].sort().join(',');
          if(key!==this.coopBonusPeerKey){
            this.coopBonusPeerKey=key;
            // Presence is only an invalidation signal, never the source of the
            // bonus. Keep the original fast cadence around server lease expiry.
            this.coopBonusChecks.burst(Date.now(),30000);
          }
        });
      })
      .on('presence',{event:'join'},({newPresences})=>{
        if(this.coopChannel===channel&&newPresences.some(p=>typeof p.playerId==='string'&&p.playerId!==playerId))
          this.coopPositionPublisher.invalidate();
      })
      .on('presence',{event:'leave'},({leftPresences})=>{
        // Presence listeners run while the channel is applying its diff.
        queueMicrotask(()=>{
          if(this.coopChannel!==channel)return;
          for(const presence of leftPresences){
            const id=presence.playerId;
            if(typeof id==='string'&&id!==playerId&&!this.hasCoopPresence(channel,id))this.removeCoopPeer(id);
          }
        });
      });
    // A host already receives its own farm's updates via farmChannel. The room
    // subscription is needed only by guests viewing another player's farm.
    if(guest)channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'farms',filter:'owner_id=eq.'+id},({new:row})=>{
      if(this.coopChannel===channel&&this.coopGuest&&row.snapshot)this.applyGuestSnapshot(row.snapshot as FarmSnapshot);
    });
    channel.subscribe(status=>{
        if(this.coopChannel!==channel)return;
        this.coopPositionPublisher.reset();
        this.coopBonusChecks.setConnected(status==='SUBSCRIBED');
        this.coopBonusChecks.burst(Date.now(),30000);
        if(status==='SUBSCRIBED'&&!(this.staff&&this.staffHidden))void channel.track({playerId});
      });
    if(!guest){
      void supabase.rpc('coop_touch').then(({error})=>{if(error)console.error(error);});
      this.coopHeartbeat=window.setInterval(()=>{void supabase!.rpc('coop_touch').then(({error})=>{if(error)console.error(error);});},10000);}
    if(guest)this.coopHeartbeat=window.setInterval(()=>{void (async()=>{const {error}=await supabase!.rpc('coop_join',{target:id});if(error&&this.coopGuest&&/Room closed|Friends only|Room full/.test(error.message))await this.leaveCoop();})().catch(console.error);},10000);
    void this.refreshPlotQuota();
  }
  private giftContext(){
    return this.farmReady&&!this.staff&&!this.staffVisit&&!this.observingId&&!this.staffWalkTransition&&this.coopOwner&&this.coopChannel&&this.coopId
      ?{room:this.coopOwner,me:this.coopId}:null;
  }
  private giftPeerName(id:string):string|null{
    const channel=this.coopChannel;
    if(!this.giftContext()||!channel||!this.hasCoopPresence(channel,id)||!this.peers.get(id)?.visible)return null;
    return this.peerLabels.get(id)?.text??null;
  }
  private giftPeerAt(x:number,y:number):string|null{
    if(!this.giftContext()||this.isGameMenuOpen()||this.seedGiftPreparing||this.seedGiftLocked)return null;
    const canvas=this.game.canvas,rect=canvas.getBoundingClientRect();
    const p=this.cameras.main.getWorldPoint((x-rect.left)*this.scale.gameSize.width/rect.width,(y-rect.top)*this.scale.gameSize.height/rect.height);
    const peers=[...this.peers].filter(([id,sprite])=>this.giftPeerName(id)&&sprite.getBounds().contains(p.x,p.y));
    return peers.sort((a,b)=>b[1].depth-a[1].depth)[0]?.[0]??null;
  }
  private async acquireSeedGift(){
    if(!this.giftContext()||this.seedGiftLocked||this.seedGiftPreparing||this.coopActBusy||this.fishingBusy||this.bulkPurchaseBusy||this.penPurchaseBusy||this.santaDrawBusy||this.housePanelBusy||this.cloudActionBusy||this.coopUiBusy||this.harvestInFlight||this.cropQueue.length||this.drainingCrops||this.isGameMenuOpen())throw Error('รายการก่อนหน้ายังไม่เสร็จ');
    this.seedGiftPreparing=true;this.cropDrag=null;
    try{
      await this.flushAutoSave();
      if(!this.giftContext()||this.saveDirty||this.savePromise||this.coopActBusy||this.fishingBusy||this.santaDrawBusy||this.bulkPurchaseBusy||this.penPurchaseBusy||this.cropQueue.length||this.drainingCrops)throw Error('บันทึกฟาร์มไม่สำเร็จ');
      this.seedGiftLocked=true;this.coopActBusy=true;
      return {p_revision:this.adminRevision,p_gift_revision:this.seedGiftRevision,p_reset:this.resetToken??null};
    }finally{this.seedGiftPreparing=false;}
  }
  private releaseSeedGift(){
    if(!this.seedGiftLocked)return;
    this.seedGiftLocked=false;this.coopActBusy=false;
    if(this.farmReady)this.scheduleAutoSave(1200);
  }
  private reconcileSeedGift(snapshot:FarmSnapshot):boolean{
    const gift=snapshot.seedGiftRevision??0,revision=snapshot.adminRevision??0;
    if(gift===this.seedGiftRevision&&revision<=this.adminRevision)return true;
    if(!this.seedGiftLocked||this.saveDirty||this.savePromise||snapshot.resetToken!==this.resetToken||
      gift!==this.seedGiftRevision+1||revision!==this.adminRevision+1||!snapshot.seedInventory)return false;
    this.farm.inventory.seeds={...snapshot.seedInventory};this.seedGiftRevision=gift;this.adminRevision=revision;
    this.farm.message='อัปเดตเมล็ดจากเซิร์ฟเวอร์แล้ว';this.refreshHud();
    if(this.activePanel==='inventory')this.openPanel('inventory');
    return true;
  }
  private initSeedGift(){
    if(this.seedGiftUi||!supabase)return;
    this.seedGiftUi=new SeedGiftUi({
      context:()=>this.giftContext(),peer:id=>this.giftPeerName(id),
      addFriend:async(id,name)=>{if(!this.giftContext()||this.giftPeerName(id)!==name)throw Error('ผู้เล่นไม่ได้อยู่ในฟาร์มแล้ว');const result=await this.repository.requestFriend(name,id);this.queueFriendRefresh();return result.status;},
      seeds:()=>this.farm.seedVariants().map(s=>({id:s.id,name:cropName(s.cropId)+' Lv.'+s.level,count:this.farm.seedCount(s.id)})),
      acquire:()=>this.acquireSeedGift(),release:()=>this.releaseSeedGift(),reconcile:s=>this.reconcileSeedGift(s),
      uncertain:()=>this.requireFreshFarmState('ยังยืนยันการส่งเมล็ดไม่ได้ กรุณาโหลดเกมใหม่เพื่อดูข้อมูลจริง'),
      broadcast:event=>{void this.coopChannel?.send({type:'broadcast',event:'seed-gift',payload:event});}
    });
    const canvas=this.game.canvas,controller=new AbortController(),signal=controller.signal;
    canvas.addEventListener('contextmenu',event=>{
      if(this.canvasGestures?.isTouchContext(event)){event.preventDefault();return;}
      const id=this.giftPeerAt(event.clientX,event.clientY);if(!id)return;
      event.preventDefault();event.stopImmediatePropagation();this.seedGiftUi?.open(id);
    },{capture:true,signal});
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{controller.abort();this.seedGiftUi?.destroy();this.seedGiftUi=undefined;});
  }


  private hasCoopPresence(channel:NonNullable<typeof this.coopChannel>,id:string):boolean {
    return Object.values(channel.presenceState<{playerId?:string}>()).some(sessions=>sessions.some(session=>session.playerId===id));
  }

  private removeCoopPeer(id:string):void {
    this.chat?.remove(id);
    this.peers.get(id)?.destroy();
    this.peerLabels.get(id)?.destroy();
    this.peers.delete(id);
    this.peerLabels.delete(id);
    this.peerTargets.delete(id);
    if(this.observingCoopPeer&&this.observingId===id)this.stopObservation();
    this.removePeerWings(id);
    this.removeFishingLine(id);
    this.holiday?.removeHat(id);
  }

  private async disconnectCoop():Promise<void>{
    this.invalidatePlotQuota();
    this.coopPositionPublisher.reset();
    this.clearWalkPeers();
    this.coopBonusChecks.reset();this.coopBonusPeerKey='';
    this.chat?.reset();
    this.cropDrag=null;
    this.clearCropPreviews();this.cropQueue=[];this.pendingHarvestKeys.clear();
    if(this.coopHeartbeat!==undefined)window.clearInterval(this.coopHeartbeat);this.coopHeartbeat=undefined;
    const previous=this.coopOwner;if(previous&&this.coopGuest)void this.repository.leaveRoom(previous).catch(console.error);
    if(this.coopChannel){const ch=this.coopChannel;void ch.send({type:'broadcast',event:'leave',payload:{id:this.coopId}});this.coopChannel=null;this.removeSceneChannel(ch);}
    document.querySelector<HTMLElement>('#coop-growth-bonus')!.hidden=true;
    if(this.coopGuest)this.mapRevision=0;
    this.coopOwner=null;this.coopGuestName='';for(const id of this.peers.keys())this.holiday?.removeHat(id);for(const sprite of this.peers.values())sprite.destroy();this.peers.clear();for(const label of this.peerLabels.values())label.destroy();this.peerLabels.clear();this.peerTargets.clear();
    for(const id of this.peerFashionLayers.keys())this.removePeerWings(id);
    for(const id of this.peerFishingLines.keys())this.removeFishingLine(id);
    document.querySelector<HTMLElement>('#coop-location')!.hidden=true;
  }
  private async leaveCoop():Promise<void>{
    if(this.coopActBusy||!this.coopGuest)return;
    const saved=this.personalSnapshot();await this.flushAutoSave();if(this.saveDirty)throw new Error('บันทึกฟาร์มไม่สำเร็จ กรุณาลองใหม่');
    await this.disconnectCoop();this.coopGuest=false;this.staffCoopVisit=false;this.ownSnapshot=null;this.guestHouseLevel=1;this.drawHouse();
    const latest=await this.repository.load().catch(()=>null);
    if(latest)this.restore(latest);else if(saved)this.restore(saved);
    const room=await this.repository.ownRoom().then(value=>{this.coopRoomKnown=true;return value;}).catch(()=>{this.coopRoomKnown=false;return null;});if(room)await this.connectCoop(room,false);else void this.refreshPlotQuota();
    this.syncCoopUi();this.authStatus.textContent='ออกจากห้องแล้ว';
  }
  private async refreshAccountDetails():Promise<void>{
    const host=document.querySelector<HTMLElement>('#account-details')!,username=document.querySelector<HTMLElement>('#account-username')!,role=document.querySelector<HTMLElement>('#account-role')!;
    host.textContent='กำลังโหลดข้อมูลบัญชี…';
    try{
      const account=await this.repository.accountInfo();if(!this.socialAlive)return;
      this.gachaAdminRole=account.isAdmin;this.rankUsername=account.username;this.ownFarmUsername=account.username;this.refreshHouseSign();username.textContent=account.username;role.textContent=account.isAdmin?'ผู้ดูแลระบบ':'ผู้เล่น';
      host.replaceChildren();
      for(const [label,value] of [['รหัสบัญชี',account.userId],['วันที่สมัคร',new Date(account.createdAt).toLocaleDateString('th-TH')]]){
        const term=document.createElement('dt'),description=document.createElement('dd');term.textContent=label;description.textContent=value;host.append(term,description);
      }
    }catch{host.textContent='โหลดข้อมูลบัญชีไม่สำเร็จ กรุณาเปิดเมนูใหม่อีกครั้ง';}
  }
  private isFriendsTabOpen():boolean{
    const modal=document.querySelector<HTMLElement>('#account-modal');
    return !!modal&&!modal.hidden&&modal.querySelector<HTMLElement>('.account-layout')?.dataset.activeTab==='friends';
  }
  private queueFriendRefresh():void{
    if(!this.isFriendsTabOpen())return;
    window.clearTimeout(this.friendRefreshTimer);
    this.friendRefreshTimer=window.setTimeout(()=>{void this.refreshFriends().catch(console.error);},100);
  }
  private async handleSocialNotice(event:string,row:Record<string,unknown>,me:string):Promise<void>{
    if(!this.socialAlive||typeof row.id!=='string')return;
    const accepted=event==='UPDATE'&&row.status==='accepted'&&row.sender_id===me;
    const incoming=event==='INSERT'&&row.status==='pending'&&row.recipient_id===me;
    const other=accepted?row.recipient_id:incoming?row.sender_id:null;
    if(typeof other!=='string'||other===me)return;
    const key=row.id+':'+row.status;if(this.socialNoticeKeys.has(key))return;
    this.socialNoticeKeys.add(key);
    if(this.socialNoticeKeys.size>256)this.socialNoticeKeys.delete(this.socialNoticeKeys.values().next().value!);
    let name=this.socialNames.get(other);
    if(!name&&supabase){
      const profile=await supabase.from('profiles').select('username').eq('id',other).maybeSingle();
      if(!profile.error&&profile.data?.username){name=String(profile.data.username);this.socialNames.set(other,name);}
    }
    if(!this.socialAlive)return;
    this.showReward('🤝',accepted?(name??'เพื่อน')+' ตอบรับคำขอเป็นเพื่อนแล้ว':(name??'ผู้เล่น')+' ส่งคำขอเป็นเพื่อนถึงคุณ');
  }
  private async refreshFriends():Promise<void>{
    if(!this.isFriendsTabOpen()||!this.socialAlive)return;
    if(this.friendRefreshRunning){this.friendRefreshAgain=true;return;}
    this.friendRefreshRunning=true;
    const list=document.querySelector<HTMLElement>('#friend-list')!,refresh=document.querySelector<HTMLButtonElement>('#friend-refresh')!;
    refresh.disabled=true;refresh.textContent='กำลังอัปเดต…';
    if(!list.childElementCount)list.textContent='กำลังโหลดรายชื่อเพื่อน…';
    try{
      const overview=await this.repository.friendOverview();if(!this.socialAlive||!this.isFriendsTabOpen())return;
      for(const row of [...overview.incoming,...overview.outgoing,...overview.accepted])this.socialNames.set(row.id,row.username);
      list.replaceChildren();
      const group=(key:string,title:string,count:number,empty:string)=>{
        const box=document.createElement('article');box.dataset.friendGroup=key;box.className='friend-group';
        const head=document.createElement('header'),label=document.createElement('b'),num=document.createElement('span');
        label.textContent=title;num.textContent=String(count);head.append(label,num);box.append(head);
        if(!count){const hint=document.createElement('p');hint.className='friend-empty';hint.textContent=empty;box.append(hint);}
        list.append(box);return box;
      };
      const incoming=group('incoming','คำขอที่ได้รับ',overview.incoming.length,'ยังไม่มีคำขอเข้ามา');
      const outgoing=group('outgoing','รอเพื่อนตอบรับ',overview.outgoing.length,'ไม่มีคำขอที่รอตอบรับ');
      const accepted=group('accepted','เพื่อนทั้งหมด',overview.accepted.length,'ยังไม่มีเพื่อนในรายชื่อ');
      const row=(host:HTMLElement,id:string,username:string)=>{
        const item=document.createElement('div');item.className='friend-row';item.dataset.friendId=id;
        const label=document.createElement('span');label.className='friend-name';label.textContent=username;item.append(label);host.append(item);return item;
      };
      for(const request of overview.incoming){
        const item=row(incoming,request.id,request.username),button=document.createElement('button');
        button.type='button';button.textContent='รับคำขอ';button.dataset.action='accept-friend';
        button.onclick=async()=>{if(button.disabled)return;button.disabled=true;button.textContent='กำลังรับ…';
          try{await this.repository.acceptFriend(request.requestId);this.showAccountFeedback('รับเพื่อนแล้ว','คุณกับ '+request.username+' เป็นเพื่อนกันแล้ว','success');await this.refreshFriends();}
          catch{this.showAccountFeedback('รับคำขอไม่สำเร็จ','กรุณาลองใหม่','error');button.disabled=false;button.textContent='รับคำขอ';}};
        item.append(button);
      }
      for(const request of overview.outgoing){
        const item=row(outgoing,request.id,request.username),badge=document.createElement('small');badge.className='friend-badge pending';badge.textContent='รอตอบรับ';item.append(badge);
      }
      for(const friend of overview.accepted){
        const item=row(accepted,friend.id,friend.username),badge=document.createElement('small'),button=document.createElement('button');
        badge.className='friend-badge '+(friend.roomOpen===true?'open':friend.roomOpen===false?'closed':'pending');
        badge.textContent=friend.roomOpen===true?'ฟาร์มเปิด':friend.roomOpen===false?'ฟาร์มปิด':'ไม่ทราบสถานะ';
        button.type='button';button.dataset.action='visit-friend';button.textContent='เข้าฟาร์ม';
        button.disabled=friend.roomOpen===false||this.coopGuest||this.coopUiBusy;
        if(this.coopGuest)button.title='กลับฟาร์มตัวเองก่อน';else if(friend.roomOpen===false)button.title='เพื่อนยังไม่เปิดฟาร์ม';
        button.onclick=async()=>{if(button.disabled||this.coopUiBusy||this.coopActBusy)return;
          this.coopUiBusy=true;button.disabled=true;button.textContent='กำลังเข้า…';this.syncCoopUi();
          try{await this.joinCoop(friend.id,friend.username);}
          catch(error){this.showAccountFeedback('เข้าฟาร์มไม่สำเร็จ',this.coopError(error),'error');}
          finally{this.coopUiBusy=false;if(this.socialAlive){this.syncCoopUi();button.disabled=friend.roomOpen===false||this.coopGuest;button.textContent='เข้าฟาร์ม';}}};
        item.append(badge,button);
      }
    }catch{if(this.socialAlive&&this.isFriendsTabOpen())list.textContent='โหลดรายชื่อไม่สำเร็จ กดอัปเดตเพื่อลองใหม่';}
    finally{this.friendRefreshRunning=false;if(this.socialAlive){refresh.disabled=false;refresh.textContent='⟳ อัปเดต';if(this.friendRefreshAgain){this.friendRefreshAgain=false;this.queueFriendRefresh();}}}
  }
  private snapshot():FarmSnapshot {const equippedFashion=this.ownedFashion();return {version:1,fashionCatalogVersion:2,equippedFashion,...legacyFashion(equippedFashion),plotLayoutVersion:2,plotRevision:this.mapRevision,resetToken:this.resetToken,adminRevision:this.adminRevision,bulkPurchaseRevision:this.bulkPurchaseRevision,seedGiftRevision:this.seedGiftRevision,houseLevel:this.houseLevel,gold:this.management.gold,level:this.management.level,exp:this.management.exp,seeds:this.farm.seedCount('turnip-lv1'),turnips:this.farm.productCount('turnip'),seedInventory:{...this.farm.inventory.seeds},harvestInventory:{...this.farm.inventory.harvest},selectedSeedId:this.farm.selectedSeedId,selectedFeedKind:this.selectedFeedKind,activeTool:this.farm.activeTool,hoeId:this.farm.hoeId,hoeUses:this.farm.hoeUses,hoeInventory:[...this.farm.hoeInventory],hoeCharges:{...this.farm.hoeCharges},animalZoneUnlocked:this.management.animalZoneUnlocked,animalZonesUnlocked:{...this.management.animalZonesUnlocked},player:{...this.position},animals:this.management.animals.map(a=>({...a})),queue:this.management.queue.map(o=>({...o})),plots:[...this.farm.plots.values()].map(plot=>({...plot}))};}
  private restore(snapshot:FarmSnapshot):void {
    this.canvasGestures?.cancel();this.resumeMobileFollow();
    const revision=this.plotRevisionOf(snapshot.plotRevision);
    if(revision<this.mapRevision){snapshot={...snapshot,plots:[...this.farm.plots.values()].map(p=>({...p})),plotRevision:this.mapRevision};}
    else this.mapRevision=revision;
    this.updateSpecialState(snapshot);
    this.resetToken=snapshot.resetToken;
    this.adminRevision=snapshot.adminRevision??0;
    this.harvestRevision=snapshot.harvestRevision??0;
    this.seedGiftRevision=snapshot.seedGiftRevision??0;
    this.bulkPurchaseRevision=snapshot.bulkPurchaseRevision??0;
    snapshot=normalizeFarmSnapshot(snapshot,tileToWorld(25,9));
    const level=Math.max(1,Math.min(10,Math.trunc(snapshot.houseLevel??1)));if(level!==this.houseLevel){this.houseLevel=level;this.drawHouse();}
    if(snapshot.version!==1||!Number.isFinite(snapshot.gold)||!Number.isFinite(snapshot.level)||!Number.isFinite(snapshot.exp)||!Number.isInteger(snapshot.seeds)||!Number.isInteger(snapshot.turnips)||!Array.isArray(snapshot.plots)||!snapshot.player||!Number.isFinite(snapshot.player.x)||!Number.isFinite(snapshot.player.y)||!Array.isArray(snapshot.animals)||!Array.isArray(snapshot.queue))throw new Error('Farm save data is invalid.');
    this.management.gold=Math.max(0,snapshot.gold);this.management.level=Math.max(1,snapshot.level);this.management.exp=Math.max(0,snapshot.exp);this.management.animalZonesUnlocked=this.penFlags(snapshot);this.management.animals.splice(0,this.management.animals.length,...snapshot.animals.filter(a=>['chicken','pig','cow'].includes(a.kind)&&Number.isFinite(a.id)));this.management.queue.splice(0,this.management.queue.length,...snapshot.queue.filter(o=>['bread','chicken-feed','pig-feed','cow-feed'].includes(o.item)&&Number.isFinite(o.startedAt)&&Number.isFinite(o.durationMs)));this.farm.inventory.seeds={...(snapshot.seedInventory??{'turnip-lv1':Math.max(0,snapshot.seeds)})};const harvest={...(snapshot.harvestInventory??{'turnip':Math.max(0,snapshot.turnips)})};for(const crop of CROPS)for(let level=1;level<=5;level++){const legacyId=`${crop.id}-lv${level}`;if(harvest[legacyId]){harvest[crop.id]=(harvest[crop.id]??0)+Math.max(0,harvest[legacyId]!);delete harvest[legacyId];}}this.farm.inventory.harvest=harvest;this.equippedFashion=normalizeFashion(snapshot.equippedFashion,snapshot.equippedWing,snapshot.santaHatEquipped===true,snapshot.wingEquipped===true,snapshot.fashionCatalogVersion===2||Object.hasOwn(snapshot,'equippedFashion'),id=>this.farm.productCount(id)>0);if(snapshot.selectedSeedId&&SEEDS.some(seed=>seed.id===snapshot.selectedSeedId))this.farm.selectedSeedId=snapshot.selectedSeedId;if(snapshot.selectedFeedKind&&['chicken','pig','cow'].includes(snapshot.selectedFeedKind))this.selectedFeedKind=snapshot.selectedFeedKind;if(snapshot.activeTool&&['hoe','seed','water','harvest','feed','steal','fish'].includes(snapshot.activeTool))this.farm.activeTool=snapshot.activeTool;
    const hoeId=snapshot.hoeId&&snapshot.hoeId in HOES?snapshot.hoeId:'stone';
    this.farm.hoeId=hoeId;
    this.farm.hoeInventory=[...new Set((snapshot.hoeInventory??[hoeId]).filter(id=>id in HOES))];
    if(!this.farm.hoeInventory.includes(hoeId))this.farm.hoeInventory.push(hoeId);
    this.farm.hoeCharges={stone:0,iron:0,diamond:0};
    for(const id of this.farm.hoeInventory){const saved=snapshot.hoeCharges?.[id],fallback=id===hoeId?snapshot.hoeUses??HOES[id].capacity:HOES[id].capacity;this.farm.hoeCharges[id]=Math.max(0,Math.min(HOES[id].capacity,Number.isFinite(saved)?saved!:fallback));}
    this.farm.hoeUses=this.farm.hoeCharges[hoeId];this.farm.plots.clear();for(const view of this.plotViews.values())view.destroy();this.plotViews.clear();this.plotVisualFrames.clear();this.dryCropMarkers.clear();this.harvestReadyMarkers.clear();this.ownSoilHighlights.clear();this.position={x:Phaser.Math.Clamp(snapshot.player.x+this.movementBeforeFarmReady.x,2*TILE_SIZE+12,MAP_WIDTH-2*TILE_SIZE-12),y:Phaser.Math.Clamp(snapshot.player.y+this.movementBeforeFarmReady.y,2*TILE_SIZE+12,MAP_HEIGHT-2*TILE_SIZE-12)};this.movementBeforeFarmReady={x:0,y:0};
    const {x,y}=this.position;
    if(this.blockers.some(b=>x+8>b.x&&x-8<b.x+b.width&&y+2>b.y&&y-14<b.y+b.height))this.position=tileToWorld(25,9);
    this.player.setPosition(this.position.x,this.position.y);
    for(const plot of snapshot.plots){if(!Number.isInteger(plot.col)||!Number.isInteger(plot.row)||!this.isCropTile(plot.col,plot.row)||typeof plot.tilled!=='boolean'||(plot.plantedAt!==null&&!Number.isFinite(plot.plantedAt)))continue;const cropId=plot.cropId==='carrot'||plot.cropId==='potato'||plot.cropId==='tomato'||plot.cropId==='pumpkin'?plot.cropId:'turnip';this.farm.plots.set(`${plot.col},${plot.row}`,{...plot,cropId:plot.cropId?cropId:null,cropLevel:plot.plantedAt===null?null:plot.cropLevel??1});this.drawPlot(plot.col,plot.row);}this.refreshHud();
  }

  private penFlags(snapshot:FarmSnapshot):Record<AnimalKind,boolean>{
    return {chicken:snapshot.animalZonesUnlocked?.chicken??snapshot.animalZoneUnlocked===true,
      pig:snapshot.animalZonesUnlocked?.pig??false,cow:snapshot.animalZonesUnlocked?.cow??false};
  }
  private requireFreshFarmState(message='สถานะคอกเปลี่ยนจากเซิร์ฟเวอร์ กรุณาโหลดเกมใหม่เพื่อป้องกันข้อมูลถูกเขียนทับ'):void{
    if(this.farmSaveConflict)return;
    this.miniFarm?.close();this.farmSaveConflict=true;this.farmReady=false;
    if(this.saveTimer!==undefined){window.clearTimeout(this.saveTimer);this.saveTimer=undefined;}
    document.querySelector<HTMLElement>('#shop-panel')!.hidden=true;
    document.querySelector<HTMLElement>('#account-modal')!.hidden=true;this.activePanel=null;
    const banner=document.querySelector<HTMLElement>('#farm-load-status')!;
    const retry=document.querySelector<HTMLButtonElement>('#farm-load-retry')!;
    banner.hidden=false;retry.hidden=false;retry.textContent='โหลดเกมใหม่';
    document.querySelector('#farm-load-message')!.textContent=message;
    retry.onclick=()=>window.location.reload();
    this.authStatus.textContent=message;
  }
  private hasUnlockedAnimalZone():boolean {return Object.values(this.management.animalZonesUnlocked).some(Boolean);}
  private selectTool(tool: Tool): void { if(this.farmSaveConflict||this.staffVisit||this.staffWalkTransition||this.observingId||(tool==='fish'&&!this.farm.productCount('wooden-rod')))return;this.syncToolChoices();if(tool==="feed"&&!this.hasUnlockedAnimalZone())return; if(tool==='steal'&&!hasThief(this.farm))return; this.farm.activeTool = tool; this.refreshHud(); this.scheduleAutoSave(); }
  private syncToolChoices():void {
    const choices=toolChoices(this.farm);
    if(choices.hoe.length&&!choices.hoe.includes(this.farm.hoeId))this.farm.equipHoe(choices.hoe[0]!);
    if(choices.seed.length&&!choices.seed.some(seed=>seed.id===this.farm.selectedSeedId))this.farm.selectedSeedId=choices.seed[0]!.id;
    if(choices.feed.length&&!choices.feed.includes(this.selectedFeedKind))this.selectedFeedKind=choices.feed[0]!;
    if(choices.steal.length&&!choices.steal.some(crop=>crop.id===this.selectedThief))this.selectedThief=choices.steal[0]!.id;
  }
  private invalidatePlotQuota():void{
    this.quotaEpoch++;this.quotaReady=false;this.quotaPending=undefined;this.quotaCheckedAt=0;
    this.farm.otherTilled=0;this.farm.otherPlanted=0;
  }
  private applyPlotQuota(quota:PlotQuota):void{
    this.serverGrowthClock.observe(quota.serverNow);
    this.farm.otherTilled=Math.max(0,quota.otherTilled);
    this.farm.otherPlanted=Math.max(0,quota.otherPlanted);
    this.quotaReady=true;this.quotaCheckedAt=Date.now();
  }
  private async refreshPlotQuota(force=false):Promise<boolean>{
    if(!supabase){this.quotaReady=true;return true;}
    if(!this.farmReady||this.staffVisit||this.observingId)return false;
    if(this.quotaPending)return this.quotaPending;
    if(this.quotaReady&&!force)return true;
    const epoch=this.quotaEpoch,room=this.coopOwner;
    const request=(async()=>{
      try{
        const data=await this.repository.plotQuota(room??undefined);
        if(this.quotaEpoch!==epoch||this.coopOwner!==room||!this.farmReady)return false;
        this.applyPlotQuota(data);this.refreshHud();return true;
      }catch{return false;}
    })();
    this.quotaPending=request;
    try{return await request;}
    finally{if(this.quotaEpoch===epoch&&this.quotaPending===request)this.quotaPending=undefined;}
  }
  private refreshHud(): void {
    this.farm.plotLimit=plotCapacity(this.houseLevel);
    this.syncToolChoices();
    if(this.farm.activeTool==='fish'&&!this.farm.productCount('wooden-rod'))this.farm.activeTool='hoe';
    const selected=this.farm.seedVariants().find(seed=>seed.id===this.farm.selectedSeedId)??this.farm.seedVariants()[0]!;
    const seedTotal=Object.values(this.farm.inventory.seeds).reduce((total,count)=>total+count,0),productTotal=Object.values(this.farm.inventory.harvest).reduce((total,count)=>total+count,0);
    document.querySelector<HTMLElement>('#header-level')!.textContent=`Lv.${this.management.level} · 🪙 ${this.management.gold}`;
    const animalTotal=['egg','bacon','milk'].reduce((sum,id)=>sum+this.farm.productCount(id),0);
    document.querySelector<HTMLElement>('#resource-counters')!.innerHTML=`<span class="resource-chip" title="เมล็ดทั้งหมด">🌱 ${seedTotal}</span><span class="resource-chip" title="ผลผลิตพืช">🧺 ${productTotal}</span><span class="resource-chip" title="ผลผลิตสัตว์">🥚 ${animalTotal}</span>`;
    const available=CROPS.find(c=>this.farm.productCount('crop-thief-'+c.id)>0);
    if(!this.farm.productCount('crop-thief-'+this.selectedThief)&&available)this.selectedThief=available.id;
    if(this.farm.activeTool==='steal'&&!hasThief(this.farm))this.farm.activeTool='harvest';
    const animalsUnlocked=this.hasUnlockedAnimalZone();
    document.querySelector<HTMLButtonElement>('#farm-actions [data-action="factory"]')!.hidden=!animalsUnlocked;
    if(!animalsUnlocked){
      if(this.farm.activeTool==='feed')this.farm.activeTool='harvest';
      if(this.openToolDropdown==='feed')this.openToolDropdown=null;
      if(this.activePanel==='factory'){
        document.querySelector<HTMLElement>('#shop-panel')!.hidden=true;
        this.activePanel=null;
      }
    }
    this.farmHud.innerHTML=toolSlots(this.farm,this.selectedFeedKind,this.selectedThief,this.openToolDropdown,animalsUnlocked)+`<div class="farm-info"><span>${this.farm.message==='เลือกจอบ แล้วกด Space บนช่องดิน'?(matchMedia('(pointer:coarse)').matches?'ลากนิ้วเพื่อเดิน · แตะเพื่อใช้อุปกรณ์ · จีบเพื่อซูม':'เลือกอุปกรณ์แล้วคลิกช่องในฟาร์ม หรือกด Space'):this.farm.message}</span><span id="plot-quota" class="plot-quota" title="นับรวมฟาร์มของคุณและทุกฟาร์ม Co-op">${(()=>{const q=this.farm.totalUsage(this.accountId,this.coopOwner??this.accountId);return !supabase||this.quotaReady?'พรวน '+q.tilled+'/'+this.farm.plotLimit+' · ปลูก '+q.planted+'/'+this.farm.plotLimit:'โควตา '+this.farm.plotLimit+' ช่อง';})()}</span><span id="crop-countdown"></span></div>`;
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(button=>button.onclick=()=>{if(this.staffVisit||this.staffWalkTransition)return;const tool=button.dataset.tool as Tool;
      if(button.hasAttribute('aria-expanded')){this.farm.activeTool=tool;this.openToolDropdown=this.openToolDropdown===tool?null:tool;this.refreshHud();this.scheduleAutoSave();}
      else{this.openToolDropdown=null;this.selectTool(tool);}
    });
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-thief]').forEach(button=>button.onclick=()=>{
      this.selectedThief=button.dataset.selectThief as import('../simulation/farming').CropId;
      this.farm.activeTool='steal';this.openToolDropdown=null;this.refreshHud();this.scheduleAutoSave();
    });
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-hoe]').forEach(button=>button.onclick=()=>{const id=button.dataset.selectHoe as 'stone'|'iron'|'diamond';this.farm.equipHoe(id);this.openToolDropdown=null;this.farm.message=`เลือก${HOES[id].name}แล้ว`;this.refreshHud();this.scheduleAutoSave();});
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-seed]').forEach(button=>button.onclick=()=>{this.farm.selectedSeedId=button.dataset.selectSeed!;this.farm.activeTool='seed';this.openToolDropdown=null;this.farm.message=`เลือก ${cropName(this.farm.seedVariants().find(seed=>seed.id===button.dataset.selectSeed)?.cropId??'turnip')} Lv.${this.farm.seedVariants().find(seed=>seed.id===button.dataset.selectSeed)?.level??1} แล้ว`;this.refreshHud();this.scheduleAutoSave();});
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-select-feed]').forEach(button=>button.onclick=()=>{this.selectedFeedKind=button.dataset.selectFeed as AnimalKind;this.farm.activeTool='feed';this.openToolDropdown=null;this.farm.message=`เลือกอาหาร${this.selectedFeedKind==='chicken'?'ไก่':this.selectedFeedKind==='pig'?'หมู':'วัว'}แล้ว · คลิกสัตว์ในคอก`;this.refreshHud();this.scheduleAutoSave();});
    document.querySelectorAll<HTMLButtonElement>('#farm-actions [data-action]').forEach(button=>button.onclick=()=>{if(this.observingId||this.staffVisit||this.staffWalkTransition)return;if(!this.farmReady){this.authStatus.textContent='กำลังโหลดฟาร์ม กรุณารอสักครู่';return;}switch(button.dataset.action){case'shop':this.openPanel('shop');return;case'market':this.openPanel('market');return;case'factory':this.openPanel('factory');return;case'inventory':this.openPanel('inventory');return;case'account':this.openAccountPanel();return;case'settings':this.openSoundSettings();return;case'staff':void this.openStaffPanel();return;case'leaderboard':this.showLeaderboard();return;}});
    this.updateCountdown(Date.now());
  }
  private updateCountdown(now:number):void{
    const label=document.querySelector<HTMLElement>('#crop-countdown');if(!label)return;
    const growing=[...this.farm.plots.values()].filter(plot=>plot.plantedAt!==null);
    if(!growing.length){label.textContent='ไม่มีพืชกำลังโต';return;}
    if(growing.some(plot=>plot.wateredAt===null)){label.textContent='มีพืชรดน้ำเพื่อเริ่มเวลา';return;}
    const remaining=Math.min(...growing.map(plot=>growthRemaining(plot.wateredAt!,this.farm.seedVariant(plot.cropId!,plot.cropLevel!).growthMs/growthRate(plot),this.cropNow(plot,now))));
    label.textContent=remaining===0?'พร้อมเก็บเกี่ยว':`โตใน ${Math.ceil(remaining/1000)} วิ`;
  }
  private itemArt(id:string):string{if(id===SANTA_HAT)return `<img class="item-art fishing-icon" src="${SANTA_HAT_ART}" alt="" width="32" height="24">`;if(FISHING_ART.has(id))return `<img class="item-art fishing-icon" src="/assets/fishing/${id}.png" alt="" width="32" height="32">`;return `<svg class="item-art" role="img" aria-label="${id}"><use href="/assets/item-art.svg#${id}"></use></svg>`;}
  private showPanelFeedback(message:string):void{
    const content=document.querySelector<HTMLElement>('#shop-content')!;
    const status=document.createElement('p');status.className='panel-feedback';status.setAttribute('role','status');status.textContent=message;
    content.prepend(status);
  }
  private async purchaseUpgrade(kind:'house'|'crop-thief',crop:import('../simulation/farming').CropId='turnip',quotedPrice?:number):Promise<boolean>{
    if(this.coopActBusy)return false;
    await this.flushAutoSave();
    if(this.saveDirty||this.coopActBusy){this.farm.message='กำลังบันทึกฟาร์ม กรุณาลองใหม่';return false;}
    this.coopActBusy=true;
    try{
      const expectedLevel=this.houseLevel+1,reset=this.resetToken;
      if(kind==='house')this.housePurchaseInFlight=true;
      const state=kind==='house'?await this.repository.purchaseHouse(expectedLevel,quotedPrice!,this.adminRevision,reset):await this.repository.purchaseThief(crop);
      if(!Number.isFinite(state.gold)||(kind==='house'&&state.houseLevel!==expectedLevel)){
        if(kind==='house')this.requireFreshFarmState('ยังยืนยันผลอัปเกรดไม่ได้ กรุณาโหลดเกมใหม่ก่อนซื้อซ้ำ');
        throw new Error('ยังไม่ได้รับผลยืนยันจากเซิร์ฟเวอร์');
      }
      if(kind==='house'){
        if(state.resetToken!==this.resetToken||(state.adminRevision??0)<this.adminRevision){this.requireFreshFarmState('ข้อมูลฟาร์มเปลี่ยนแล้ว กรุณาโหลดใหม่');return false;}
        this.restore({...state,player:{...this.position}});
      }else{
        this.management.gold=state.gold;
        for(const c of CROPS)this.farm.inventory.harvest['crop-thief-'+c.id]=state.harvestInventory?.['crop-thief-'+c.id]??0;
      }
      this.farm.message=kind==='house'?'อัปเกรดบ้านแล้ว':'ซื้อที่ขโมยพืชแล้ว';
      this.refreshHud();
      return true;
    }catch(error){
      const code=String((error as {code?:string})?.code??'');
      // A lost response requires reconciliation; the new target-level RPC
      // also refuses a stale target, so no subsequent tier can be charged.
      if(kind==='house'&&this.farmReady&&!/^(P0001|42501|22[0-9A-Z]{3}|PGRST20[0-9])$/.test(code))
        this.requireFreshFarmState('ยังยืนยันผลอัปเกรดไม่ได้ กรุณาโหลดเกมใหม่ก่อนซื้อซ้ำ');
      this.farm.message=String((error as {message?:string})?.message??error);this.refreshHud();return false;
    }
    finally{this.housePurchaseInFlight=false;this.coopActBusy=false;if(this.saveDirty)this.scheduleAutoSave();}
  }
  private async purchaseAnimalPen(kind:AnimalKind):Promise<void>{
    if(this.penPurchaseBusy||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId||!this.farmReady)return;
    if(!supabase){this.management.unlockAnimalZone(kind,this.houseLevel);this.farm.message=this.management.message;this.refreshHud();return;}
    this.penPurchaseBusy=true;
    let ownsActionLock=false;
    const label=kind==='chicken'?'ไก่':kind==='pig'?'หมู':'วัว';
    const originalReset=this.resetToken;
    try{
      await this.flushAutoSave();
      if(this.saveDirty||!this.farmReady||this.coopActBusy||this.coopGuest)throw new Error('บันทึกฟาร์มเดิมไม่สำเร็จ กรุณาลองใหม่');
      this.coopActBusy=true;ownsActionLock=true;this.penPurchaseInFlight=true;
      const state=await this.repository.purchaseAnimalPen(kind,this.adminRevision,originalReset);
      if(state.resetToken!==this.resetToken){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
      this.applyAdminUpdate(state);
      if((state.adminRevision??0)===this.adminRevision&&this.penFlags(state)[kind]&&!this.management.animalZonesUnlocked[kind])
        this.restore({...state,player:{...this.position}});
      if(!this.penFlags(state)[kind]||!this.management.animalZonesUnlocked[kind])throw new Error('เซิร์ฟเวอร์ยังไม่ยืนยันคอกที่ซื้อ');
      this.farm.message='ปลดล็อกคอก'+label+'แล้ว · บันทึกบนเซิร์ฟเวอร์แล้ว';
    }catch(error){
      const message=String((error as {message?:string}).message??error);
      if(message.includes('Farm reset')){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
      if(ownsActionLock&&this.farmReady){
        // A lost response is ambiguous: reconcile from the server before
        // reporting success. Retrying the same entitlement is idempotent.
        const latest=await Promise.race([this.repository.load().catch(()=>null),new Promise<null>(resolve=>window.setTimeout(()=>resolve(null),6000))]);
        if(latest&&latest.resetToken!==this.resetToken){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
        if(latest){
          this.applyAdminUpdate(latest);
          if((latest.adminRevision??0)===this.adminRevision&&this.penFlags(latest)[kind]&&!this.management.animalZonesUnlocked[kind])
            this.restore({...latest,player:{...this.position}});
          if(this.penFlags(latest)[kind]&&this.management.animalZonesUnlocked[kind]){
            this.farm.message='คอก'+label+'ปลดล็อกแล้ว · ยืนยันจากเซิร์ฟเวอร์';
          }else this.farm.message=message==='Admin update pending'?'ข้อมูลเปลี่ยน กรุณาลองใหม่':message;
        }else this.farm.message='ยังยืนยันผลซื้อไม่ได้ ลองใหม่ได้โดยจะไม่หักเงินซ้ำ';
      }else if(this.farmReady)this.farm.message=message;
    }finally{
      this.penPurchaseBusy=false;this.penPurchaseInFlight=false;
      if(ownsActionLock)this.coopActBusy=false;
      if(this.farmReady){
        this.refreshHud();
        if(this.saveDirty)this.scheduleAutoSave();
      }
    }
  }
  private ownedFashion():EquippedFashion{
    return normalizeFashion(this.equippedFashion,null,false,false,true,id=>this.farm.productCount(id)>0);
  }
  private hasEquippedFashion(id:FashionItemId):boolean {
    const slot=fashionSlot(id);return !!slot&&this.equippedFashion[slot]===id;
  }
  private toggleEquippedFashion(id:FashionItemId):void{
    this.equippedFashion=toggleFashion(this.equippedFashion,id,item=>this.farm.productCount(item)>0);
  }
  private destroyFashionLayers(rendered:RenderedFashion):void{
    for(const slot of FASHION_SLOTS){rendered[slot]?.layers.forEach(layer=>layer?.destroy());delete rendered[slot];}
  }
  private removePeerWings(id:string):void {
    const rendered=this.peerFashionLayers.get(id);if(rendered)this.destroyFashionLayers(rendered);
    this.peerFashionLayers.delete(id);
  }
  private renderFashionSet(time:number,sprite:Phaser.GameObjects.Sprite,key:string,fashion:Readonly<EquippedFashion>,rendered:RenderedFashion,local=false):void{
    const head=fashion.head&&(!local||this.farm.productCount(fashion.head)>0)?fashion.head:null;
    const back=fashion.back&&(!local||this.farm.productCount(fashion.back)>0)?fashion.back:null;
    this.holiday.updateHat(key,sprite,head==='santa-hat',time);
    for(const slot of FASHION_SLOTS){
      const candidate=fashion[slot];
      const id=candidate&&candidate!=='santa-hat'&&(!local||this.farm.productCount(candidate)>0)?candidate:null;
      const current=rendered[slot];
      if(current&&current.id!==id){current.layers.forEach(layer=>layer?.destroy());delete rendered[slot];}
      if(id){
        const layers=this.animateWing(time,sprite,id,rendered[slot]?.layers,!!head,!!back);
        if(!rendered[slot])rendered[slot]={id,layers};
      }
    }
  }
  private animateWing(time:number, sprite:Phaser.GameObjects.Sprite,
    id:WingId,layers?:WingLayers,headOccupied=false,backOccupied=false
  ):WingLayers {
    if(newFashion(id))return animateFashion(time,sprite,id,this.makeFashionGraphics,layers,headOccupied,backOccupied);
    if(!layers){
      const draw=()=>{
        const wing=this.add.graphics();
        const ice=id==='wing02';
        const palette:Record<number,number>={0x70bfff:0x36ffee,0x263d6c:0x12254e,0x79a2ce:0x125eb2,0xc4e4f9:0x24bbe0,0xf2faff:0x94ffee,0x52799e:0x1d80b0,0xdfedf9:0x55efd5};
        const polygon=(color:number,alpha:number,points:number[][])=>{
          wing.fillStyle(ice?(palette[color]??color):color,alpha);
          wing.fillPoints(points.map(([x,y])=>({x,y})),true);
        };
        polygon(0x70bfff,0.24,[[0,4],[9,-7],[25,-16],[43,-31],[49,-31],[48,-15],[41,0],[28,15],[14,19],[2,12]]);
        if(ice){
          polygon(0x70bfff,0.30,[[3,3],[34,-6],[43,5],[32,23],[17,26],[3,13]]);
          polygon(0x263d6c,1,[[3,3],[30,-3],[40,5],[34,15],[24,18],[17,24],[11,22],[5,12]]);
          polygon(0x79a2ce,1,[[5,4],[30,0],[37,5],[31,13],[22,16],[16,21],[12,19],[8,11]]);
          polygon(0xc4e4f9,1,[[8,6],[29,2],[33,5],[27,11],[19,12],[14,18],[11,13]]);
          polygon(0xf2faff,0.9,[[13,7],[28,3],[29,5],[22,8],[16,10]]);
        }
        const tips=[[44,-27],[43,-16],[38,-6],[31,4],[24,11]];
        for(const [x,y] of tips){
          polygon(0x263d6c,1,[[4,3],[x-9,y+1],[x-3,y],[x,y-3],[x+1,y+4],[x-3,y+10],[x-8,y+12],[9,15]]);
          polygon(0x79a2ce,1,[[7,4],[x-8,y+3],[x-2,y],[x-1,y+4],[x-5,y+9],[10,13]]);
          polygon(0xc4e4f9,1,[[8,4],[x-7,y+4],[x-2,y+1],[x-3,y+5],[x-8,y+8],[10,10]]);
          polygon(0xf2faff,1,[[12,4],[x-9,y+4],[x-4,y+2],[x-7,y+5],[14,7]]);
        }
        polygon(0x52799e,1,[[1,0],[8,-5],[17,-6],[24,-9],[25,-4],[21,3],[15,8],[8,9],[2,6]]);
        polygon(0xdfedf9,1,[[2,0],[8,-4],[16,-5],[23,-8],[21,-2],[15,2],[8,5],[3,4]]);
        polygon(0xffffff,0.9,[[5,-1],[10,-4],[18,-5],[14,-2],[8,1]]);
        wing.fillStyle(0xe5faff,0.82);
        wing.fillRect(32,-13,2,2).fillRect(26,-5,2,1).fillRect(16,6,2,1);
        return wing;
      };
      layers=[draw(),draw(),id==='wing02'?this.add.graphics():undefined];
    }
    const backY=sprite.y-sprite.displayHeight*0.5-3;
    const wingSpacing=sprite.displayWidth*0.24;
    layers.slice(0,2).forEach((wing,index)=>{
      if(!wing)return;
      const side=index===0?-1:1,beat=Math.sin(time/170);
      wing.setVisible(true).setPosition(sprite.x+side*wingSpacing,backY)
        .setDepth(sprite.depth-0.1).setScale(side*(0.85+0.12*beat),0.91)
        .setRotation(side*(0.10+0.18*beat)).setAlpha(0.84+0.12*Math.sin(time/280));
    });
    const sparks=layers[2];
    if(sparks){
      sparks.clear().setPosition(sprite.x,backY).setDepth(sprite.depth-0.05);
      for(let i=0;i<8;i++){
        const phase=((time+i*173)%1120)/1120;
        const x=(i%2===0?-1:1)*(13+(i%4)*5+phase*14),y=5-i*2-phase*24;
        const alpha=Math.sin(Math.PI*phase)*0.85;
        sparks.fillStyle(0x4fffe3,alpha*0.25).fillRect(x-2,y-2,5,5);
        sparks.fillStyle(0xc1fff2,alpha).fillRect(x,y-1,1,3).fillRect(x-1,y,3,1);
      }
    }
    return layers;
  }

  private applyOutfit(outfit:Outfit):void{
    this.outfit=outfit;
    this.player.setTexture(outfit==='gardener-man'?'farmer':outfit).setScale(isDetailedOutfit(outfit)?0.75:1.5);
  }
  private async loadOutfit():Promise<void>{
    if(!supabase)return;
    if(this.outfitLoadPending)return this.outfitLoadPending;
    const request=(async()=>{
      const owner_id=await this.repository.userId();
      const {data,error}=await supabase!.from('farm_characters').select('selected,unlocked').eq('owner_id',owner_id).maybeSingle();
      if(error)throw error;
      if(data&&Object.hasOwn(OUTFITS,data.selected)){
        this.unlockedOutfits=Array.isArray(data.unlocked)?data.unlocked:[];
        this.applyOutfit(data.selected as Outfit);
      }
      this.outfitLoaded=true;
    })();
    this.outfitLoadPending=request;
    try{await request;}finally{if(this.outfitLoadPending===request)this.outfitLoadPending=undefined;}
  }
  private async openHousePanel():Promise<void>{
    if(this.seedGiftPreparing||this.seedGiftLocked||this.housePanelBusy||this.coopGuest||this.staffVisit||this.observingId||!this.farmReady)return;
    const panel=document.querySelector<HTMLElement>('#shop-panel')!,content=document.querySelector<HTMLElement>('#shop-content')!;
    const generation=++this.housePanelGeneration;
    const current=()=>!panel.hidden&&panel.dataset.mode==='house'&&generation===this.housePanelGeneration;
    let tab:HouseTab='upgrade';
    this.activePanel=null;panel.dataset.mode='house';panel.hidden=false;
    document.querySelector<HTMLElement>('#shop-title')!.textContent='บ้านของคุณ';
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{++this.housePanelGeneration;panel.hidden=true;this.activePanel=null;};
    content.textContent='กำลังโหลดข้อมูลบ้าน…';
    try{
      // One fresh price catalog on opening. The wardrobe uses the initial
      // account load, waiting for that request instead of fetching it twice.
      const [loadedPrices]=await Promise.all([this.repository.upgradePrices(),this.outfitLoaded?Promise.resolve():this.loadOutfit()]);
      if(!current())return;
      this.upgradePriceCatalog=loadedPrices;
      const render=(message?:string,purchasedLevel?:number)=>{
        if(!current())return;
        const prices=this.upgradePriceCatalog;
        const model={level:this.houseLevel,gold:this.management.gold,outfit:this.outfit,unlocked:this.unlockedOutfits,
          prices,saleSettings:this.saleSettings,tab,previewAdmin:this.canTestFashionGacha()};
        content.innerHTML=houseMenuMarkup(model);
        if(message){const status=content.querySelector<HTMLElement>('#house-result')!;status.textContent=message;status.classList.add('panel-feedback');}
        for(const button of content.querySelectorAll<HTMLButtonElement>('[data-house-tab]'))button.onclick=()=>{
          if(this.housePanelBusy)return;
          tab=button.dataset.houseTab==='characters'?'characters':'upgrade';render();
          content.querySelector<HTMLButtonElement>('[data-house-tab="'+tab+'"]')?.focus();content.scrollTop=0;
        };
        const lock=(button:HTMLButtonElement)=>{
          if(this.housePanelBusy||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId||!this.farmReady)return false;
          this.housePanelBusy=true;
          content.querySelectorAll<HTMLButtonElement>('button').forEach(control=>control.disabled=true);
          button.textContent='กำลังยืนยันกับเซิร์ฟเวอร์…';
          return true;
        };
        const upgrade=content.querySelector<HTMLButtonElement>('#upgrade-house');
        if(upgrade)upgrade.onclick=async()=>{
          const level=this.houseLevel,key='house-'+(level+1),price=prices[key];
          if(level!==model.level||this.upgradePriceCatalog[key]!==price){render('ราคาอัปเกรดหรือระดับบ้านเปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');return;}
          if(!housePriceValid(level+1,price)||(!this.canTestFashionGacha()&&!houseSaleOpen(level+1,this.saleSettings))||this.management.gold<price||!lock(upgrade))return;
          let success=false;
          try{success=await this.purchaseUpgrade('house','turnip',price);}
          finally{this.housePanelBusy=false;}
          const confirmed=success&&this.houseLevel===level+1;
          render(this.farm.message,confirmed?this.houseLevel:undefined);
        };
        for(const button of content.querySelectorAll<HTMLButtonElement>('[data-outfit]'))button.onclick=async()=>{
          if(!supabase)return;
          const id=button.dataset.outfit as Outfit;
          if(!Object.hasOwn(OUTFITS,id)||id===this.outfit)return;
          const locked=id.startsWith('owner-')&&!this.unlockedOutfits.includes(id);
          const price=prices['character-'+id];
          if(locked&&(isLegacyOutfit(id)||this.upgradePriceCatalog['character-'+id]!==price||(isNewPremiumOutfit(id)?this.saleSettings['character:'+id]!==true:this.saleSettings['character:'+id]===false))){render('ราคา หรือสถานะการขายเปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');return;}
          if(locked&&(!Number.isSafeInteger(price)||price<0||this.management.gold<price))return;
          if(!lock(button))return;
          let ownsLock=false,message='เลือกตัวละครไม่สำเร็จ';
          try{
            await this.flushAutoSave();
            if(this.saveDirty||this.coopActBusy||!this.farmReady)throw new Error('กำลังบันทึกฟาร์ม กรุณาลองใหม่');
            this.coopActBusy=true;ownsLock=true;
            const {data,error}=await supabase!.rpc('farm_choose_character',{outfit:id});
            if(error)throw error;
            if(!data||data.selected!==id||!Array.isArray(data.unlocked)||!Number.isFinite(data.gold))throw new Error('ยังไม่ได้รับผลยืนยันจากเซิร์ฟเวอร์');
            this.management.gold=data.gold;
            this.unlockedOutfits=data.unlocked;
            this.applyOutfit(data.selected as Outfit);
            message=locked?'ปลดล็อกและเลือกตัวละครแล้ว':'เลือกตัวละครแล้ว';
            this.farm.message=message;this.refreshHud();
          }catch(error){
            const code=String((error as {code?:string})?.code??'');
            if(ownsLock&&locked&&this.farmReady&&!/^(P0001|42501|22[0-9A-Z]{3}|PGRST20[0-9])$/.test(code))
              this.requireFreshFarmState('ยังยืนยันการซื้อตัวละครไม่ได้ กรุณาโหลดเกมใหม่เพื่อรักษายอดเหรียญ');
            message=String((error as {message?:string})?.message??error);
          }
          finally{
            if(ownsLock)this.coopActBusy=false;
            this.housePanelBusy=false;
            if(this.saveDirty)this.scheduleAutoSave();
          }
          render(message);
        };
        if(purchasedLevel!==undefined){
          content.insertAdjacentHTML('beforeend',houseCelebrationMarkup(purchasedLevel,prices));
          const close=content.querySelector<HTMLButtonElement>('#house-celebration-close')!;
          const base=content.querySelector<HTMLElement>('.house-menu')!;base.inert=true;
          close.onclick=()=>{close.closest('.house-celebration-backdrop')?.remove();base.inert=false;content.querySelector<HTMLButtonElement>('[data-house-tab="upgrade"]')?.focus();};
          close.focus();
        }
      };
      this.houseMenuRender=()=>{if(current()&&!this.housePanelBusy&&!content.querySelector('.house-celebration-backdrop'))render();};
      render();content.scrollTop=0;
    }catch(error){if(current()){
      content.textContent='โหลดข้อมูลบ้านไม่สำเร็จ';
      const retry=document.createElement('button');retry.type='button';retry.textContent='ลองใหม่';retry.onclick=()=>void this.openHousePanel();content.append(retry);
    }console.error(error);}
  }
  private async addThiefShopCard(panel:HTMLElement,content:HTMLElement):Promise<void>{
    try{
      const prices=await this.repository.upgradePrices();
      if(panel.hidden||panel.dataset.mode!=='shop'||this.shopTab!=='tools'||this.houseLevel<3)return;
      for(const crop of CROPS){
        if(this.saleSettings['thief:'+crop.id]===false)continue;
        const card=document.createElement('article');card.className='hoe-card';
        card.innerHTML=`<span>🧤</span><b>ที่ขโมย${crop.name}</b><small>ใช้ได้ 1 ครั้ง · เฉพาะ${crop.name}</small><button type="button">🪙 ${this.shopPrice(prices['crop-thief-'+crop.id]??0)}</button>`;
        content.querySelector('.hoe-shop-grid')?.append(card);
        const button=card.querySelector('button')!;button.disabled=this.saleSettings['thief:'+crop.id]===false;button.onclick=()=>{button.disabled=true;void this.purchaseUpgrade('crop-thief',crop.id).then(()=>{this.openPanel('shop','tools');this.showPanelFeedback(this.farm.message);});};
      }
    }catch(error){console.error('Upgrade prices unavailable',error);}
  }
  private showLeaderboard():void {
    const panel=document.querySelector<HTMLElement>('#shop-panel')!;
    if(!panel.hidden)return;
    this.activePanel=null;panel.dataset.mode='leaderboard';panel.hidden=false;
    document.querySelector<HTMLElement>('#shop-title')!.textContent='อันดับผู้เล่น';
    const close=document.querySelector<HTMLButtonElement>('#shop-close')!;
    this.stopLeaderboard?.();
    this.stopLeaderboard=openLeaderboard(document.querySelector<HTMLElement>('#shop-content')!,this.rankUsername||this.coopName);
    close.onclick=()=>{panel.hidden=true;this.stopLeaderboard?.();this.stopLeaderboard=undefined;};
    close.focus();
  }

  private miniFarmView():MiniFarmView|null{
    // Do not read a borrowed farm while observing or walking as staff.
    if(!this.farmReady||this.farmSaveConflict||!this.accountId||this.staffVisit||this.staffWalkTransition||this.observingId)return null;
    const home=this.coopGuest?this.ownSnapshot?.plots:this.farm.plots.values();
    if(!home)return null;
    const coop=this.coopGuest&&this.coopOwner?this.farm.plots.values():null;
    return projectMiniFarm(this.accountId,home,coop,(id,level)=>this.farm.seedVariant(id,level).growthMs);
  }
  private openSoundSettings():void {
    const panel=document.querySelector<HTMLElement>('#shop-panel')!;
    this.activePanel=null;
    panel.dataset.mode='settings';
    document.querySelector<HTMLElement>('#shop-title')!.textContent='ตั้งค่า';
    const content=document.querySelector<HTMLElement>('#shop-content')!;
    this.farmAudio.renderSettings(content);
    const label=document.createElement('label');
    label.className='name-preference';
    const toggle=document.createElement('input');
    toggle.type='checkbox';
    toggle.checked=this.showNames;
    toggle.onchange=()=>{
      this.showNames=toggle.checked;
      localStorage.setItem('farm.showNames',this.showNames?'on':'off');
    };
    label.append(toggle,'แสดงชื่อผู้เล่นบนหัวตัวละคร');
    content.append(label);
    this.miniFarm?.mountSettings(content);
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{this.miniFarm?.closeSettings();panel.hidden=true;};
    panel.hidden=false;
  }

  private canSelfGrant():boolean {
    return !!supabase&&this.staff&&!!this.accountId&&this.farmReady&&!this.farmSaveConflict&&!this.coopGuest&&!this.staffVisit&&!this.staffWalkTransition&&!this.observingId;
  }
  private staffGrantOptions():GrantOption[]{
    const options:GrantOption[]=this.farm.seedVariants().map(seed=>({id:'seed:'+seed.id,name:'เมล็ด'+cropName(seed.cropId)+' Lv.'+seed.level,group:'เมล็ดพันธุ์',count:this.farm.seedCount(seed.id),capacity:1000000,art:this.itemArt(seed.cropId)}));
    const add=(id:string,name:string,group:GrantOption['group'],art=this.itemArt(id))=>options.push({id:'item:'+id,name,group,count:this.farm.productCount(id),capacity:1000000,art});
    for(const crop of CROPS)add(crop.id,crop.name,'ผลผลิต');
    for(const [id,name] of [['egg','ไข่'],['bacon','เบคอน'],['milk','นมวัว']] as const)add(id,name,'ผลผลิต');
    for(const [id,name] of Object.entries(FISHING_ITEMS))add(id,name,id.endsWith('-feed')?'อาหารสัตว์':id==='shop-coupon'?'อื่น ๆ':'ตกปลา');
    for(const id of ['stone','iron','diamond'] as const)options.push({id:'hoe:'+id,name:HOES[id].name+' (จำนวนใช้)',group:'อุปกรณ์',count:this.farm.hoeCharges[id]??0,capacity:HOES[id].capacity,art:this.itemArt('hoe-'+id)});
    for(const [id,effect] of Object.entries(FASHION_EFFECTS))add(id,effect.name,'แฟชั่น',grantFashionPreview(id,effect.icon));
    add(SANTA_HAT,'Santa Hat','แฟชั่น');
    for(const crop of CROPS)add('crop-thief-'+crop.id,'ที่ขโมย'+crop.name,'อื่น ๆ','🧤');
    return options;
  }
  private async grantStaffSelf(option:GrantOption,quantity:number):Promise<void>{
    if(this.selfGrantBusy)return;
    this.selfGrantSelection=option.id;
    if(!this.canSelfGrant()||this.coopActBusy||this.bulkPurchaseBusy||this.penPurchaseBusy||this.fishingBusy||this.santaDrawBusy){
      if(this.activePanel==='inventory'&&!this.coopActBusy){this.openPanel('inventory');this.showPanelFeedback('ยังเพิ่มไอเทมไม่ได้ กรุณาลองใหม่');}return;
    }
    const item=option.id;
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>option.capacity-option.count)return;
    const owner=this.accountId,reset=this.resetToken;
    this.selfGrantBusy=true;
    let lock=false,message='เพิ่มไอเทมไม่สำเร็จ กรุณาลองใหม่';
    try{
      await this.flushAutoSave();
      if(!this.canSelfGrant()||this.accountId!==owner||this.resetToken!==reset||this.activePanel!=='inventory'||this.saveDirty||this.coopActBusy||this.fishingBusy||this.santaDrawBusy)throw Error('บันทึกความคืบหน้าไม่สำเร็จ กรุณาลองใหม่');
      this.coopActBusy=true;lock=true;
      const revision=this.adminRevision,requestId=crypto.randomUUID();
      const send=()=>this.repository.grantStaffSelf(item,quantity,requestId,revision,reset);
      let result:Awaited<ReturnType<FarmRepository['grantStaffSelf']>>;
      try{result=await send();}
      catch(error){
        const code=String((error as {code?:string}).code??'');
        if(code==='P0001'||code==='42501')throw error;
        try{result=await send();}
        catch{this.requireFreshFarmState('ยังยืนยันผลการเพิ่มไอเทมไม่ได้ กรุณาโหลดข้อมูลล่าสุดก่อนทำใหม่');return;}
      }
      if(result.requestId!==requestId||result.item!==item||result.quantity!==quantity||result.state.resetToken!==reset||this.accountId!==owner||(result.state.adminRevision??0)<this.adminRevision||(result.state.adminRevision??0)<=revision){
        this.requireFreshFarmState('ข้อมูลฟาร์มเปลี่ยนไป กรุณาโหลดข้อมูลล่าสุด');return;
      }
      this.applyAdminUpdate(result.state);
      if(!this.farmReady)return;
      message='เพิ่ม '+option.name+' ×'+quantity.toLocaleString('th-TH')+' สำเร็จ';
    }catch(error){
      const detail=String((error as {message?:string}).message??error);
      if(detail.includes('Farm reset')||detail.includes('Admin update pending')){this.requireFreshFarmState('ข้อมูลฟาร์มเปลี่ยนไป กรุณาโหลดข้อมูลล่าสุด');return;}
      if(detail.includes('Staff only')){this.staff=false;message='สิทธิ์ผู้ดูแลถูกยกเลิก';}
      else if(detail.includes('capacity'))message='จำนวนเกินความจุของไอเทม';
      else if(detail.includes('Return to own farm'))message='กลับฟาร์มตัวเองก่อนเพิ่มไอเทม';
      else if(detail.includes('Cosmetic catalog unavailable'))message='ไอเทมนี้ยังไม่เปิดใช้งาน';
    }finally{
      this.selfGrantBusy=false;if(lock)this.coopActBusy=false;
      if(this.farmReady){this.farm.message=message;this.refreshHud();if(this.activePanel==='inventory'){this.openPanel('inventory');this.showPanelFeedback(message);}if(this.saveDirty)this.scheduleAutoSave();}
    }
  }
  private fashionCrateContains(x:number,y:number):boolean{
    return x>=722&&x<=766&&y>=245&&y<=284;
  }
  private nearFashionCrate():boolean{
    // fishingSpot accepts up to 48 world px from its shore edge. Apply
    // that same reach from the wooden crate's physical rectangle.
    const x=Math.round(this.position.x),y=Math.round(this.position.y);
    const dx=Math.max(722-x,0,x-766),dy=Math.max(257-y,0,y-284);
    return Math.hypot(dx,dy)<=48;
  }
  private tryOpenFashionCrate():void{
    if(!this.farmReady||this.coopActBusy||this.gachaBusy||this.seedGiftPreparing||this.seedGiftLocked||this.staffWalkTransition||this.isGameMenuOpen())return;
    if(!this.nearFashionCrate()){
      this.farm.message='เดินเข้าใกล้กล่องสุ่มก่อน';this.refreshHud();return;
    }
    this.requestGachaCatalog?.();this.openFashionGacha();
  }
  private drawFashionCrate():void{
    // Opposite the owner's plaque, on the same front grass strip. A
    // decorative world target; never consumes a crop cell or collider.
    this.fashionCrate?.destroy();
    const c=this.add.container(744,282).setDepth(282),g=this.add.graphics(),lid=this.add.graphics(),light=this.add.graphics();
    // Static box and hardware; only the lid position and light transform
    // change when the crate breathes. No per-frame graphics rebuilding.
    g.fillStyle(0x2c4932,.35).fillEllipse(0,2,45,8);
    g.fillStyle(0x4e3328).fillRect(-22,-22,44,24);
    g.fillStyle(0xa66b3e).fillRect(-20,-20,40,20);
    g.fillStyle(0xc68b51).fillRect(-19,-20,38,5).fillRect(-19,-13,38,4).fillRect(-19,-6,38,4);
    g.fillStyle(0x795035).fillRect(-19,-15,38,1).fillRect(-19,-8,38,1).fillRect(-19,-1,38,1);
    g.fillStyle(0x595b51).fillRect(-19,-20,5,20).fillRect(14,-20,5,20);
    g.fillStyle(0xa6a188).fillRect(-17,-18,1,16).fillRect(16,-18,1,16);
    g.fillStyle(0x735833).fillRect(-4,-17,8,5);
    // The amber seam glows through the ajar lid. The small halo and
    // edge light are deliberately translucent, not a flashing beacon.
    light.setPosition(0,-20);
    light.fillStyle(0xead094,.18).fillEllipse(0,-1,49,15);
    light.fillStyle(0xffdb88,.38).fillEllipse(0,-1,42,10);
    light.fillStyle(0xffdc9b,.8).fillRect(-19,-3,38,3);
    light.fillStyle(0xffecb7,.9).fillRect(-16,-2,32,1);
    lid.fillStyle(0x4d382a).fillRect(-23,-27,46,9);
    lid.fillStyle(0xd6a064).fillRect(-21,-26,42,6);
    lid.fillStyle(0xedb979).fillRect(-20,-26,40,1);
    lid.fillStyle(0x595b51).fillRect(-19,-25,5,6).fillRect(14,-25,5,6);
    lid.fillStyle(0xa6a188).fillRect(-17,-24,1,5).fillRect(16,-24,1,5);
    lid.fillStyle(0x735833).fillRect(-4,-21,8,6);
    lid.fillStyle(0xebc27b).fillRect(-3,-20,6,4).fillRect(-1,-18,2,2);
    const breathe=(phase:number)=>{
      // Lift/brightness share one phase: a wider opening lets more light out.
      lid.setY(-2-4*phase);
      light.setAlpha(.2+.5*phase).setScale(.88+.12*phase,.55+.45*phase);
    };
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation:Phaser.Tweens.Tween|undefined;
    const syncMotion=()=>{
      animation?.stop();animation=undefined;
      breathe(motion.matches?.25:0);
      if(!motion.matches)animation=this.tweens.addCounter({from:0,to:1,duration:2400,yoyo:true,repeat:-1,ease:'Sine.inOut',onUpdate:t=>breathe(t.getValue()??0)});
    };
    syncMotion();
    motion.addEventListener('change',syncMotion);
    c.once(Phaser.GameObjects.Events.DESTROY,()=>{motion.removeEventListener('change',syncMotion);animation?.stop();});
    const label=this.add.text(0,-40,'กล่องสุ่ม',{fontFamily:'Arial, sans-serif',fontSize:'10px',fontStyle:'bold',color:'#ffe9ae',stroke:'#3d3629',strokeThickness:3}).setOrigin(.5).setResolution(2);
    c.add([g,light,lid,label]);this.fashionCrate=c;
  }
  private canTestFashionGacha():boolean{return this.staff||this.gachaAdminRole===true;}
  private fashionGachaSaleOpen():boolean{return this.saleSettings['gear:fashion-gacha']===true;}
  private maybeReadGachaAdmin():void{
    if(!supabase||this.gachaAdminRole!==undefined||this.gachaAdminLookup||this.fashionGachaSaleOpen()||this.fashionGachaPrice()===null||this.coopGuest||this.staffVisit||this.observingId)return;
    this.gachaAdminLookup=true;const owner=this.accountId;
    void this.repository.accountInfo().then(account=>{if(this.socialAlive&&this.accountId===owner){this.gachaAdminRole=account.isAdmin;if(this.activePanel==='gacha')this.openFashionGacha();}}).catch(()=>{this.gachaAdminRole=false;}).finally(()=>{this.gachaAdminLookup=false;});
  }
  private fashionGachaPrice():number|null{
    const price=this.upgradePriceCatalog['fashion-gacha'];return Number.isSafeInteger(price)&&price!>0?price!:null;
  }
  private gachaLocked():boolean{
    return !supabase||!this.farmReady||this.farmSaveConflict||this.coopGuest||!!this.staffVisit||!!this.observingId||this.staffWalkTransition||this.seedGiftPreparing||this.seedGiftLocked||!this.nearFashionCrate();
  }
  private openFashionGacha():void{
    const panel=document.querySelector<HTMLElement>('#shop-panel')!,content=document.querySelector<HTMLElement>('#shop-content')!;
    this.activePanel='gacha';panel.dataset.mode='gacha';panel.hidden=false;
    document.querySelector<HTMLElement>('#shop-title')!.textContent='กล่องสุ่ม';
    this.maybeReadGachaAdmin();
    content.innerHTML=fashionGachaMarkup({gold:this.management.gold,price:this.fashionGachaPrice(),saleOpen:this.fashionGachaSaleOpen(),admin:this.canTestFashionGacha(),owned:id=>id!==this.gachaHiddenItem&&this.farm.productCount(id)>0,busy:this.gachaBusy,locked:!!this.gachaLocked(),lockedReason:this.nearFashionCrate()?'กลับฟาร์มของตัวเองก่อน':'เดินเข้าใกล้กล่องสุ่มก่อน',animating:this.gachaAnimating,last:this.gachaLast,message:this.gachaMessage,error:this.gachaError});
    const feedback=content.querySelector<HTMLElement>('.gacha-feedback');if(feedback)feedback.textContent=this.gachaMessage;
    const draw=content.querySelector<HTMLButtonElement>('[data-gacha-draw]')!;
    draw.onclick=()=>void this.drawFashionGacha();
    const latest=content.querySelector<HTMLButtonElement>('[data-gacha-latest]');if(latest)latest.onclick=()=>{if(this.gachaLast&&!this.gachaBusy)this.showGachaPopup(this.gachaLast,false);};
    content.querySelector<HTMLButtonElement>('[data-gacha-back]')!.onclick=()=>{panel.hidden=true;this.activePanel=null;};
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{panel.hidden=true;this.activePanel=null;};
  }
  private closeGachaPopup():void{
    this.events.off(Phaser.Scenes.Events.SHUTDOWN,this.closeGachaPopup,this);
    this.gachaPopup?.close();this.gachaPopup=undefined;
    if(this.activePanel==='gacha')document.querySelector<HTMLButtonElement>('[data-gacha-latest]')?.focus();
  }
  private showGachaPopup(item:GachaFashionId,animated:boolean):void{
    this.closeGachaPopup();
    this.gachaPopup=openFashionReveal(item,animated,{
      skip:()=>this.gachaSkip?.(),
      dismiss:()=>this.closeGachaPopup(),
      inventory:()=>{this.closeGachaPopup();this.openPanel('inventory');}
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,this.closeGachaPopup,this);
  }
  private async drawFashionGacha():Promise<void>{
    if(this.gachaBusy||this.gachaLocked()||this.coopActBusy||this.fishingBusy||this.santaDrawBusy||this.penPurchaseBusy||this.bulkPurchaseBusy||this.selfGrantBusy||this.harvestInFlight||this.cropQueue.length||this.drainingCrops)return;
    const price=this.fashionGachaPrice();
    if(price===null||(!this.fashionGachaSaleOpen()&&!this.canTestFashionGacha())||this.management.gold<price||GACHA_FASHION_IDS.every(id=>this.farm.productCount(id)>0))return;
    this.gachaBusy=true;this.gachaLast=undefined;this.gachaMessage='';this.gachaError=false;this.openFashionGacha();
    let lock=false;
    const owner=this.accountId,reset=this.resetToken;
    try{
      // Flush the current walking position as part of the existing save
      // pipeline, not a new location query or polling loop.
      this.scheduleAutoSave();await this.flushAutoSave();
      if(this.fashionGachaPrice()!==price)throw Error('ราคาเปลี่ยนแปลง กรุณาเปิดใหม่');
      if(!this.fashionGachaSaleOpen()&&!this.canTestFashionGacha())throw Error('กล่องสุ่มยังปิดอยู่');
      if(!owner||this.accountId!==owner||this.resetToken!==reset||this.activePanel!=='gacha'||this.gachaLocked()||this.saveDirty||this.savePromise||this.coopActBusy||this.fishingBusy||this.santaDrawBusy||this.bulkPurchaseBusy||this.penPurchaseBusy||this.harvestInFlight||this.cropQueue.length||this.drainingCrops)throw Error('การบันทึกยังไม่พร้อม กรุณาลองใหม่');
      this.coopActBusy=true;lock=true;this.gachaInFlight=true;
      const revision=this.adminRevision,requestId=crypto.randomUUID();
      const previous=new Set(GACHA_FASHION_IDS.filter(id=>this.farm.productCount(id)>0));
      const send=()=>this.repository.drawFashion(requestId,revision,price,reset);
      let result:Awaited<ReturnType<FarmRepository['drawFashion']>>;
      try{result=await send();}
      catch(error){
        const code=String((error as {code?:string}).code??'');
        if(code==='P0001'||code==='42501')throw error;
        try{result=await send();}
        catch{this.requireFreshFarmState('ยังยืนยันผลการสุ่มไม่ได้ กรุณาโหลดฟาร์มใหม่ก่อนสุ่มอีกครั้ง');return;}
      }
      const item=result.item as GachaFashionId,state=result.state;
      const nextRevision=state.adminRevision??0;
      if(this.accountId!==owner||state.resetToken!==reset||this.resetToken!==reset||nextRevision!==revision+1||nextRevision<this.adminRevision||!GACHA_FASHION_IDS.includes(item)||previous.has(item)||result.cost!==price||result.rarity!==FASHION_EFFECTS[item].rarity||!(Number(state.harvestInventory?.[item])>0)){
        this.requireFreshFarmState('พบข้อมูลการสุ่มเปลี่ยนแปลง กรุณาโหลดฟาร์มใหม่ก่อนสุ่มอีกครั้ง');return;
      }
      this.gachaHiddenItem=item;this.applyAdminUpdate(state);
      if(!this.farmReady)return;
      // The authoritative reward is already committed and applied exactly
      // once. This is a short mystery-card opening, not a fake odds reel.
      if(this.activePanel==='gacha'&&!document.hidden&&this.socialAlive){
        const animated=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(animated){
          this.gachaAnimating=true;this.openFashionGacha();this.showGachaPopup(item,true);
          await new Promise<void>(resolve=>{
            const finish=()=>{window.clearTimeout(timer);this.events.off(Phaser.Scenes.Events.SHUTDOWN,finish);if(this.gachaSkip===finish)this.gachaSkip=undefined;resolve();};
            const timer=window.setTimeout(finish,2550);this.gachaSkip=finish;this.events.once(Phaser.Scenes.Events.SHUTDOWN,finish);
          });
          this.gachaAnimating=false;
        }
        if(this.farmReady&&this.socialAlive&&this.activePanel==='gacha'){
          if(animated)this.gachaPopup?.reveal();else this.showGachaPopup(item,false);
        }
      }
      this.gachaHiddenItem=undefined;this.gachaLast=item;this.gachaMessage='ได้รับ '+FASHION_EFFECTS[item].name+' แล้ว สามารถสวมใส่จากกระเป๋าได้';
    }catch(error){
      const detail=String((error as {message?:string}).message??error);
      if(detail.includes('Farm reset')||detail.includes('Admin update pending')){this.requireFreshFarmState('ข้อมูลฟาร์มเปลี่ยนแปลง กรุณาโหลดใหม่ก่อนสุ่ม');return;}
      this.gachaError=true;
      this.gachaMessage=detail.includes('Return to own farm')?'กลับฟาร์มของตัวเองก่อนสุ่ม':detail.includes('เดินไปใกล้')?'เดินเข้าใกล้กล่องสุ่มก่อน':detail.includes('เงินไม่เพียงพอ')?'ทองไม่เพียงพอ':detail.includes('สะสมแฟชั่นครบแล้ว')?'สะสมแฟชั่นครบแล้ว':detail.includes('ยังไม่เปิดใช้งาน')?'ยังไม่เปิดให้สุ่ม · รอผู้ดูแลตั้งราคา':detail.includes('ปิด')?'กล่องสุ่มยังปิดอยู่':detail.includes('ราคาเปลี่ยนแปลง')?'ราคาเปลี่ยนแปลง กรุณาเปิดกล่องใหม่':detail.includes('การบันทึกยังไม่พร้อม')?detail:'สุ่มไม่สำเร็จ กรุณาลองใหม่';
    }finally{
      this.gachaBusy=false;this.gachaInFlight=false;this.gachaAnimating=false;this.gachaHiddenItem=undefined;this.gachaSkip=undefined;if(lock)this.coopActBusy=false;
      if(this.farmReady&&this.socialAlive){this.refreshHud();if(this.activePanel==='gacha')this.openFashionGacha();if(this.saveDirty)this.scheduleAutoSave();}
    }
  }
  private commerceSummary(mode:'shop'|'market'|'inventory'):string {
    const copy={shop:['ร้านค้าของฟาร์ม','ซื้อเมล็ด อุปกรณ์ และสัตว์เพื่อพัฒนาฟาร์ม'],market:['ตลาดของฟาร์ม','เปลี่ยนผลผลิตที่สะสมเป็นเหรียญ'],inventory:['กระเป๋าของฉัน','ดูของที่มีและเลือกใช้ไอเทมพิเศษ']}[mode];
    const icon=mode==='shop'?'🛒':mode==='market'?'🧺':'🎒';
    return `<div class="commerce-summary"><div class="commerce-summary-copy"><span class="commerce-summary-icon" aria-hidden="true">${icon}</span><div><h3>${copy[0]}</h3><p>${copy[1]}</p></div></div><div class="shop-balance"><small>เหรียญของคุณ</small><b>🪙 ${this.management.gold.toLocaleString('th-TH')}</b>${mode==='shop'&&this.discountUntil>Date.now()?'<span class="commerce-discount">ส่วนลด 10% ทำงานอยู่</span>':''}</div></div>`;
  }

  private groupCommerceInventory(grid:Element):void {
    const groups=new Map<string,Element[]>();
    for(const card of Array.from(grid.children)){
      const group=(card as HTMLElement).dataset.inventoryGroup??'ไอเทมอื่น ๆ';
      const cards=groups.get(group)??[];cards.push(card);groups.set(group,cards);
    }
    const order=['เมล็ดพันธุ์','ผลผลิตพืช','ปศุสัตว์','สัตว์ในฟาร์ม','อุปกรณ์','อุปกรณ์ตกปลา','ผลผลิตจากการตกปลา','เครื่องแต่งกาย','ไอเทมพิเศษ'];
    for(const title of [...order,...Array.from(groups.keys()).filter(key=>!order.includes(key))]){
      const cards=groups.get(title);if(!cards?.length)continue;
      const heading=document.createElement('div');heading.className='commerce-inventory-heading';
      const label=document.createElement('h3');label.textContent=title;
      const badge=document.createElement('small');badge.textContent=cards.length+' ประเภท';
      heading.append(label,badge);grid.append(heading,...cards);
    }
  }

  private openPanel(mode:'shop'|'market'|'factory'|'inventory'|'gacha', shopTab:'seeds'|'tools'|'animals'|'factory'=this.shopTab, shopCrop:'turnip'|'carrot'|'potato'|'tomato'|'pumpkin'=this.shopCrop):void{
    if(this.bulkPurchaseBusy||this.seedGiftPreparing||this.seedGiftLocked&&mode!=='inventory')return;
    if(mode==='gacha'){this.openFashionGacha();return;}
    if(mode==='factory'&&!this.hasUnlockedAnimalZone())return;
    this.activePanel=mode;const panel=document.querySelector<HTMLElement>('#shop-panel')!,title=document.querySelector<HTMLElement>('#shop-title')!,content=document.querySelector<HTMLElement>('#shop-content')!;
    this.shopTab=shopTab;this.shopCrop=shopCrop;panel.dataset.mode=mode;panel.hidden=false;title.textContent=mode==='shop'?'ร้านค้าฟาร์ม':mode==='factory'?'โรงงานผลิตอาหารสัตว์':mode==='inventory'?'กระเป๋าไอเทม':'ตลาดรับซื้อผลผลิต';
    if(mode==='shop'||mode==='factory'||mode==='inventory'){
      const tabs=mode==='shop'?`<nav class="shop-tabs commerce-tabs" aria-label="หมวดร้านค้า">${([['seeds','🌱 เมล็ด'],['tools','⛏️ อุปกรณ์'],['animals','🐓 สัตว์']] as const).map(([id,label])=>`<button type="button" data-shop-tab="${id}" class="${shopTab===id?'active':''}" aria-pressed="${shopTab===id}">${label}</button>`).join('')}</nav>`:'';
      const cropArt:Record<string,string>={turnip:this.itemArt('turnip'),potato:this.itemArt('potato'),carrot:this.itemArt('carrot'),tomato:this.itemArt('tomato'),pumpkin:this.itemArt('pumpkin')};
      const animalNames={chicken:'ไก่',pig:'หมู',cow:'วัว'};
      const animalArt:Record<AnimalKind,string>={chicken:this.itemArt('chicken'),pig:this.itemArt('pig'),cow:this.itemArt('cow')};
      const inventoryListing=()=>{const wingCard=(Object.keys(FASHION_EFFECTS) as WingId[]).filter(id=>this.farm.productCount(id)>0).map(id=>{const item=FASHION_EFFECTS[id];return `<button type="button" class="inventory-card fashion-item" data-rarity="${item.rarity}" data-inventory-group="แฟชั่นตกแต่ง" data-wing-toggle="${id}" aria-pressed="${this.hasEquippedFashion(id)}"><span>${grantFashionPreview(id,item.icon)}</span><div><b>${item.name}</b>${rarityBadge(item.rarity)}<small>${this.hasEquippedFashion(id)?'สวมใส่อยู่':'กดเพื่อสวมใส่'} · ตกแต่งเท่านั้น</small></div><strong>x${this.farm.productCount(id)}</strong></button>`;}).join('');const rows:Array<{icon:string;name:string;count:number;detail:string}>=[];for(const seed of this.farm.seedVariants())if(this.farm.seedCount(seed.id)>0)rows.push({icon:this.itemArt(seed.cropId),name:`เมล็ด${cropName(seed.cropId)} Lv.${seed.level}`,count:this.farm.seedCount(seed.id),detail:'เมล็ดพันธุ์'});for(const crop of CROPS)if(this.farm.productCount(crop.id)>0)rows.push({icon:this.itemArt(crop.id),name:crop.name,count:this.farm.productCount(crop.id),detail:'ผลผลิตพืช'});for(const [id,name,kind] of [['egg','ไข่','chicken'],['bacon','เบคอน','pig'],['milk','นมวัว','cow'],['chicken-feed','อาหารไก่','chicken'],['pig-feed','อาหารหมู','pig'],['cow-feed','อาหารวัว','cow']] as const)if(this.farm.productCount(id)>0)rows.push({icon:this.itemArt(id),name,count:this.farm.productCount(id),detail:'ปศุสัตว์'});for(const c of CROPS)if(this.farm.productCount('crop-thief-'+c.id)>0)rows.push({icon:'🧤',name:'ที่ขโมย'+c.name,count:this.farm.productCount('crop-thief-'+c.id),detail:'อุปกรณ์'});for(const id of this.farm.hoeInventory)if(this.farm.hoeCharges[id]>0)rows.push({icon:this.itemArt(`hoe-${id}`),name:HOES[id].name,count:this.farm.hoeCharges[id],detail:`จำนวนใช้คงเหลือ · สูงสุด ${HOES[id].capacity}`});for(const kind of ['chicken','pig','cow'] as const){const count=this.management.animals.filter(animal=>animal.kind===kind).length;if(count)rows.push({icon:animalArt[kind],name:animalNames[kind],count,detail:'สัตว์ในฟาร์ม'});}return `<div class="commerce-section-title"><h3>ไอเทมที่มี</h3><small>จำนวนคงเหลือในกระเป๋า</small></div><div class="inventory-grid">${wingCard}${rows.map(item=>`<article class="inventory-card" data-inventory-group="${item.detail.startsWith('จำนวนใช้')?'อุปกรณ์':item.detail}"><span>${item.icon}</span><div><b>${item.name}</b><small>${item.detail}</small></div><strong>×${item.count}</strong></article>`).join('')}</div>`;};
      const listing=mode==='inventory'?inventoryListing():mode==='factory'?factoryMenuMarkup({unlocked:this.management.animalZonesUnlocked,costs:{chicken:this.management.animalSettings.chicken.feedCropCost,pig:this.management.animalSettings.pig.feedCropCost,cow:this.management.animalSettings.cow.feedCropCost},stock:id=>this.farm.productCount(id),art:id=>this.itemArt(id)}):shopTab==='seeds'?`<p class="shop-lead">เลือกซื้อเมล็ด · ระดับเมล็ดยังคงให้ผลผลิตเพิ่มขึ้น</p><nav class="crop-tabs commerce-crop-tabs" aria-label="ชนิดพืช">${CROPS.map(crop=>`<button type="button" data-shop-crop="${crop.id}" class="${shopCrop===crop.id?'active':''}" aria-pressed="${shopCrop===crop.id}">${cropArt[crop.id]}<span>${crop.name}</span></button>`).join('')}</nav>${(()=>{const crop=CROPS.find(item=>item.id===shopCrop)??CROPS[0]!;return `<article class="shop-crop"><header><span class="crop-badge">${cropArt[crop.id]}</span><div><b>${crop.name}</b><small>เมล็ด Lv.1–5 · เก็บผลผลิตเป็นชนิดพืชเดียวกัน</small></div></header><div class="seed-levels">${this.farm.seedVariants(crop.id).map(seed=>`<div class="seed-level"><b class="commerce-level">Lv.${seed.level}</b><span class="commerce-seed-art" aria-hidden="true">${cropArt[crop.id]}</span><small class="commerce-stock">มี ${this.farm.seedCount(seed.id)} เมล็ด</small><div class="commerce-specs"><small>เวลาโต <b>${Math.ceil(seed.growthMs/1000)} วิ</b></small><small>ผลผลิต <b>×${seed.harvestQuantity}</b></small></div><button type="button" data-buy-seed="${seed.id}"><span>เลือกจำนวนซื้อ</span><strong>🪙 ${this.shopPrice(seed.seedPrice).toLocaleString('th-TH')}</strong></button></div>`).join('')}</div></article>`;})()}`:shopTab==='tools'?`<div class="hoe-shop-grid">${(['stone','iron','diamond'] as const).map(id=>`<article class="hoe-card"><span>${this.itemArt(`hoe-${id}`)}</span><b>${HOES[id].name}</b><small>พรวน ${HOES[id].capacity} ช่อง</small><button type="button" data-buy-hoe="${id}">🪙${this.shopPrice(this.hoePrices[id])}</button></article>`).join('')}</div>`:`<div class="animal-zone-list">${(['chicken','pig','cow'] as const).map(kind=>{const unlocked=this.management.animalZonesUnlocked[kind],count=this.management.animals.filter(a=>a.kind===kind).length;return `<article class="animal-zone-card ${unlocked?'unlocked':'locked'}"><header>${animalArt[kind]}<div><b>${ANIMAL_PENS[kind].label}</b><small>${unlocked?'🔓 ปลดล็อกแล้ว':`🔒 ยังล็อก · ปลดล็อกโซนนี้ ${ANIMAL_ZONE_PRICES[kind].toLocaleString("en-US")} เหรียญ`}</small></div></header><p>${count} ตัว · ผลผลิต ${this.management.animalSettings[kind].productionMinutes} นาที</p>${unlocked?`<button type="button" data-buy-animal="${kind}">ซื้อ${animalNames[kind]} 🪙${this.shopPrice(this.animalPrices[kind])}</button>`:`<button type="button" data-unlock-zone="${kind}">ปลดล็อกเล้า 🪙${ANIMAL_ZONE_PRICES[kind].toLocaleString("en-US")}</button>`}</article>`;}).join('')}</div>`;
      content.innerHTML=`${mode==='factory'?'':this.commerceSummary(mode)}${tabs}${listing}`;
      if(mode==='inventory'&&this.canSelfGrant())mountStaffSelfGrant(content,this.staffGrantOptions(),this.selfGrantBusy||this.coopActBusy,this.selfGrantSelection,(option,quantity)=>void this.grantStaffSelf(option,quantity));
      if(mode==='inventory'){
        const grid=content.querySelector('.inventory-grid')!;
        for(const [id,name] of Object.entries({...FISHING_ITEMS,[SANTA_HAT]:'Santa hat'})){
          if(id.endsWith('-feed')||this.farm.productCount(id)<1)continue;
          const coupon=id==='shop-coupon',hat=id===SANTA_HAT;
          const usable=coupon||hat;
          const row=document.createElement(usable?'button':'article');row.className='inventory-card'+(hat?' fashion-item':'');if(hat)row.dataset.rarity='rare';
          row.dataset.inventoryGroup=hat?'เครื่องแต่งกาย':coupon?'ไอเทมพิเศษ':id.startsWith('fish-')?'ผลผลิตจากการตกปลา':'อุปกรณ์ตกปลา';
          const icon=document.createElement('span');icon.innerHTML=this.itemArt(id);
          const label=document.createElement('div');
          const title=document.createElement('b');title.textContent=name;label.append(title);if(hat)label.insertAdjacentHTML('beforeend',rarityBadge('rare'));
          const hint=document.createElement('small');hint.textContent=usable?(coupon?'กดใช้ส่วนลด':this.hasEquippedFashion(SANTA_HAT)?'สวมอยู่ · กดเพื่อถอด':'กดเพื่อสวมหมวก'):(row.dataset.inventoryGroup??'ไอเทม');label.append(hint);
          const count=document.createElement('strong');count.textContent='×'+this.farm.productCount(id);
          row.append(icon,label,count);
          if(row instanceof HTMLButtonElement){
            row.type='button';
            if(hat)row.setAttribute('aria-pressed',String(this.hasEquippedFashion(SANTA_HAT)));
            row.onclick=()=>{
              if(coupon){void this.doFishing('coupon');return;}
              if(this.coopActBusy||this.gachaBusy||!this.farm.productCount(SANTA_HAT))return;
              this.toggleEquippedFashion(SANTA_HAT);
              this.scheduleAutoSave();this.openPanel('inventory');
            };
          }
          grid.append(row);
        }
        if(!grid.childElementCount){const empty=document.createElement('p');empty.className='empty-market';empty.textContent='กระเป๋ายังว่าง';grid.replaceWith(empty);}else this.groupCommerceInventory(grid);
      }
      if(mode==='shop'&&shopTab==='tools'&&this.houseLevel>=2){
        const gear=document.createElement('div');gear.className='hoe-shop-grid commerce-gear-grid';
        for(const [action,key] of [['rod','wooden-rod'],['bait','fishing-bait']] as const){
          if(this.saleSettings['gear:'+key]===false)continue;
          if(action==='rod'&&this.farm.productCount(key))continue;
          const price=this.upgradePriceCatalog[key];
          if(price===undefined)continue;
          const name=FISHING_ITEMS[key]!;
          const item=document.createElement('article');item.className='hoe-card';
          const label=document.createElement('b');label.textContent=name;
          const image=document.createElement('span');image.innerHTML=this.itemArt(key);
          const buy=document.createElement('button');buy.textContent=(action==='bait'?'เลือกจำนวน · ':'ซื้อ · ')+'🪙 '+this.shopPrice(price).toLocaleString('th-TH');
          if(action==='bait'){
            buy.dataset.buyBait=key;
            buy.onclick=()=>this.openBuyQuantity(content,key,name,'gear:'+key,()=>this.upgradePriceCatalog[key]);
          }else buy.onclick=()=>void this.doFishing(action);
          const stock=document.createElement('small');stock.textContent='มี '+this.farm.productCount(key)+' ชิ้น';item.append(image,label,stock,buy);gear.append(item);
        }
        if(gear.childElementCount){content.insertAdjacentHTML('beforeend','<div class="commerce-section-title"><h3>อุปกรณ์ตกปลา</h3><small>ปลดล็อกเมื่อบ้านขั้น 2</small></div>');content.append(gear);}
      }
      content.querySelectorAll<HTMLButtonElement>('[data-wing-toggle]').forEach(button=>button.onclick=()=>{
        const id=button.dataset.wingToggle as WingId;
        if(this.coopActBusy||this.gachaBusy||!Object.hasOwn(FASHION_EFFECTS,id)||!this.farm.productCount(id))return;
        this.toggleEquippedFashion(id);
        this.scheduleAutoSave();
        this.openPanel('inventory');
        content.querySelector<HTMLButtonElement>('[data-wing-toggle='+id+']')?.focus();
      });
      content.querySelectorAll<HTMLButtonElement>('[data-buy-seed],[data-buy-hoe],[data-buy-animal]').forEach(button=>{
        const id=button.dataset.buySeed?'seed:'+button.dataset.buySeed:button.dataset.buyHoe?'hoe:'+button.dataset.buyHoe:'animal:'+button.dataset.buyAnimal;
        if(this.saleSettings[id]===false)button.closest('.seed-level,.hoe-card,.animal-zone-card')?.remove();
      });
      if(mode==='shop'&&shopTab==='animals'){
        content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(button=>{
          if(this.saleSettings['animal:'+button.dataset.unlockZone]===false)button.closest('.animal-zone-card')?.remove();
        });
      }
      for(const list of content.querySelectorAll('.seed-levels,.animal-zone-list')){
        if(mode==='shop'&&!list.childElementCount)list.textContent='ขณะนี้ไม่มีสินค้าเปิดขาย';
      }
      content.querySelectorAll<HTMLButtonElement>('[data-shop-tab]').forEach(button=>button.onclick=()=>this.openPanel('shop',button.dataset.shopTab as 'seeds'|'tools'|'animals'));
      content.querySelectorAll<HTMLButtonElement>('[data-shop-crop]').forEach(button=>button.onclick=()=>this.openPanel('shop','seeds',button.dataset.shopCrop as typeof this.shopCrop));
      content.querySelectorAll<HTMLButtonElement>('[data-buy-seed]').forEach(button=>button.onclick=()=>{
        const id=button.dataset.buySeed!;
        const seed=this.farm.seedVariants().find(item=>item.id===id);
        if(seed)this.openBuyQuantity(content,id,cropName(seed.cropId)+' Lv.'+seed.level,'seed:'+id,()=>this.farm.seedVariants().find(item=>item.id===id)?.seedPrice);
      });
      content.querySelectorAll<HTMLButtonElement>('[data-buy-hoe]').forEach(button=>button.onclick=()=>{const id=button.dataset.buyHoe as 'stone'|'iron'|'diamond';this.management.buyHoe(this.farm,id,this.shopPrice(this.hoePrices[id]));this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('shop','tools',shopCrop);this.showPanelFeedback(this.farm.message);});
      if(mode==='shop'&&shopTab==='animals'){
        content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(button=>{
          const kind=button.dataset.unlockZone as AnimalKind;
          const required=ANIMAL_ZONE_HOUSE_LEVEL[kind];
          if(this.houseLevel>=required)return;
          button.disabled=true;
          button.textContent='ต้องการบ้านขั้น '+required;
        });
      }
      content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(button=>button.onclick=async()=>{
        if(this.coopGuest||this.coopActBusy||this.penPurchaseBusy||!this.farmReady)return;
        content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(b=>b.disabled=true);
        button.textContent='กำลังบันทึกการซื้อ…';
        await this.purchaseAnimalPen(button.dataset.unlockZone as AnimalKind);
        if(!this.farmReady)return;
        const panel=document.querySelector<HTMLElement>('#shop-panel')!;
        if(!panel.hidden&&this.activePanel==='shop'&&this.shopTab==='animals'){
          this.openPanel('shop','animals',shopCrop);this.showPanelFeedback(this.farm.message);
        }
      });
      if(this.penPurchaseBusy)content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(button=>button.disabled=true);
      content.querySelectorAll<HTMLButtonElement>('[data-buy-animal]').forEach(button=>button.onclick=()=>{if(this.coopActBusy)return;this.management.buyAnimal(button.dataset.buyAnimal as 'chicken'|'pig'|'cow',this.farm.inventory,Date.now(),price=>this.shopPrice(price));this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('shop','animals',shopCrop);this.showPanelFeedback(this.farm.message);});
      content.querySelectorAll<HTMLButtonElement>('[data-make-feed]').forEach(button=>button.onclick=()=>{const kind=button.dataset.makeFeed as AnimalKind;if(this.coopActBusy||!this.management.animalZonesUnlocked[kind])return;this.management.makeFeed(this.farm.inventory,kind);this.farm.message=this.management.message;this.refreshHud();this.scheduleAutoSave();this.openPanel('factory');this.showPanelFeedback(this.farm.message);});
    }else{
      const products=CROPS;
      const animalProducts=[['egg','ไข่',this.itemArt('egg'),'chicken'],['bacon','เบคอน',this.itemArt('bacon'),'pig'],['milk','นมวัว',this.itemArt('milk'),'cow']] as const;
      content.innerHTML=`${this.commerceSummary('market')}<p class="market-note">ราคาต่อชิ้นตามชนิดของผลผลิต · ระดับเมล็ดมีผลต่อจำนวนผลผลิตที่ได้รับ</p><div class="commerce-section-title"><h3>ผลผลิตพืช</h3><small>ขายผลผลิตจากการเพาะปลูก</small></div><div class="market-list">${products.map(crop=>`<article><span>${this.itemArt(crop.id)}</span><div><b>${crop.name}</b><small class="commerce-stock">มี ${this.farm.productCount(crop.id)} ชิ้น</small><small class="commerce-unit">🪙 ${this.farm.seedVariant(crop.id,1).sellPrice.toLocaleString('th-TH')} / ชิ้น</small></div><button type="button" data-sell-product="${crop.id}" ${this.farm.productCount(crop.id)===0?'disabled':''}>ขายผลผลิต</button></article>`).join('')}</div><div class="commerce-section-title"><h3>ผลผลิตปศุสัตว์</h3><small>จากสัตว์ในฟาร์ม</small></div><div class="market-list">${animalProducts.map(([id,name,icon,kind])=>`<article><span>${icon}</span><div><b>${name}</b><small class="commerce-stock">มี ${this.farm.productCount(id)} ชิ้น</small><small class="commerce-unit">🪙 ${this.management.animalSettings[kind].sellPrice.toLocaleString('th-TH')} / ชิ้น</small></div><button type="button" data-sell-animal="${id}" ${this.farm.productCount(id)===0?'disabled':''}>ขายผลผลิต</button></article>`).join('')}</div>`;
      const fishList=document.createElement('div');fishList.className='market-list';
      const pricesPending:Array<()=>void>=[];
      for(const id of ['fish-carp','fish-snakehead','fish-tilapia']){
        const card=document.createElement('article');
        const icon=document.createElement('span');icon.innerHTML=this.itemArt(id);
        const label=document.createElement('div');
        const name=FISHING_ITEMS[id]!;
        const quantity=this.farm.productCount(id);
        const price=()=>this.upgradePriceCatalog[id]??0;
        const title=document.createElement('b');title.textContent=name;
        const stock=document.createElement('small');stock.className='commerce-stock';stock.textContent='มี '+quantity+' ชิ้น';
        const detail=document.createElement('small');detail.className='commerce-unit';
        const paintPrice=()=>{detail.textContent='🪙 '+price().toLocaleString('th-TH')+' / ชิ้น';};
        paintPrice();pricesPending.push(paintPrice);
        label.append(title,stock,detail);
        const sell=document.createElement('button');sell.textContent=this.saleSettings['product:'+id]===false?'ปิดรับซื้อ':!quantity?'ไม่มีผลผลิต':'ขายผลผลิต';sell.disabled=!quantity||this.saleSettings['product:'+id]===false;
        sell.onclick=()=>this.openSaleQuantity(content,id,name,price,amount=>{
          this.farm.inventory.harvest[id]=this.farm.productCount(id)-amount;
          this.management.gold+=amount*price();
          this.management.message='ขาย '+name+' '+amount+' ตัว ได้ '+(amount*price())+' เหรียญ';
        });
        card.append(icon,label,sell);fishList.append(card);
      }
      content.insertAdjacentHTML('beforeend','<div class="commerce-section-title"><h3>ผลผลิตจากการตกปลา</h3><small>ปลาที่จับได้</small></div>');content.append(fishList);
      if(supabase)void this.repository.upgradePrices().then(prices=>{
        this.upgradePriceCatalog=prices;
        if(fishList.isConnected)pricesPending.forEach(paint=>paint());
      }).catch(console.error);
      content.querySelectorAll<HTMLButtonElement>('[data-sell-product],[data-sell-animal]').forEach(button=>{
        const id=button.dataset.sellProduct??button.dataset.sellAnimal;
        if(this.saleSettings['product:'+id]===false){button.disabled=true;button.textContent='ปิดรับซื้อ';}
        else if(button.disabled)button.textContent='ไม่มีผลผลิต';
      });
      content.querySelectorAll<HTMLButtonElement>('[data-sell-product]').forEach(button=>button.onclick=()=>{
        const crop=products.find(item=>item.id===button.dataset.sellProduct);
        if(!crop)return;
        this.openSaleQuantity(content,crop.id,crop.name,()=>this.farm.seedVariant(crop.id,1).sellPrice,
          quantity=>{if(this.management.sellProducts(this.farm.inventory,crop.id,this.farm.seedVariants(),quantity)>0)recordTutorialAction('sell');});
      });
      content.querySelectorAll<HTMLButtonElement>('[data-sell-animal]').forEach(button=>button.onclick=()=>{
        const product=animalProducts.find(([id])=>id===button.dataset.sellAnimal);
        if(!product)return;
        const [id,name,,kind]=product;
        const price=()=>this.management.animalSettings[kind].sellPrice;
        this.openSaleQuantity(content,id,name,price,quantity=>{
          this.farm.inventory.harvest[id]=this.farm.productCount(id)-quantity;
          const value=quantity*price();
          this.management.gold+=value;
          this.management.message='ขาย '+name+' '+quantity+' ชิ้น ได้ '+value+' เหรียญ';
        });
      });
    }
    if(this.coopGuest && mode==='shop' && shopTab==='animals'){
      content.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach(b=>{b.disabled=true;});
    }
    if(this.coopGuest){
      const note=document.createElement('p');note.className='shop-lead';note.textContent='ซื้อขายด้วยเงินและกระเป๋าของคุณ';content.prepend(note);
    }
    if(mode==='shop'&&shopTab==='tools'&&this.houseLevel>=3)void this.addThiefShopCard(panel,content);
    document.querySelector<HTMLButtonElement>('#shop-close')!.onclick=()=>{panel.hidden=true;this.activePanel=null;};
  }
  private openBuyQuantity(content:HTMLElement,id:string,name:string,saleKey:string,price:()=>number|undefined):void {
    if(this.coopActBusy||this.bulkPurchaseBusy||this.saleSettings[saleKey]===false||!this.farmReady)return;
    const basePrice=price();
    if(basePrice===undefined)return;
    const unitPrice=this.shopPrice(basePrice);
    const maximum=Math.min(999,unitPrice===0?999:Math.max(0,Math.floor(this.management.gold/unitPrice)));
    const tab=this.shopTab,crop=this.shopCrop;
    content.innerHTML=`
      <form class="market-quantity market-buy-quantity">
        <div class="commerce-quantity-heading"><span class="commerce-quantity-art">${this.itemArt(id==='fishing-bait'?id:id.split('-lv')[0]!)}</span><div><small>ร้านค้าฟาร์ม</small><h3></h3><p class="market-unit-price"></p></div></div>
        <label for="shop-buy-number">จำนวนที่จะซื้อ (พิมพ์หรือเลื่อนแถบ)</label>
        <div class="market-quantity-value"><input id="shop-buy-number" class="market-quantity-number" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" value="${maximum?1:0}" aria-describedby="shop-buy-note" ${maximum?'':'disabled'}><output class="commerce-quantity-output" aria-hidden="true" for="shop-buy-number shop-buy-quantity">${maximum?1:0}</output><button type="button" data-max ${maximum?'':'disabled'}>สูงสุด</button></div>
        <input id="shop-buy-quantity" type="range" aria-label="ปรับจำนวนด้วยแถบเลื่อน" min="${maximum?1:0}" max="${maximum}" value="${maximum?1:0}" step="1" ${maximum?'':'disabled'}>
        <div class="commerce-quantity-range"><small>${maximum?1:0} ชิ้น</small><small>สูงสุด ${maximum.toLocaleString('th-TH')} ชิ้น</small></div>
        <p id="shop-buy-note" class="commerce-buy-note" role="status" hidden></p><p class="market-total" aria-live="polite"></p>
        <div class="market-quantity-actions"><button type="button" data-back>ย้อนกลับ</button><button type="submit" ${maximum?'':'disabled'}>ยืนยันซื้อ</button></div>
      </form>`;
    const form=content.querySelector<HTMLFormElement>('form')!;
    form.querySelector('h3')!.textContent=(id==='fishing-bait'?'ซื้อ ':'ซื้อเมล็ด ')+name;
    form.querySelector('.market-unit-price')!.textContent=unitPrice.toLocaleString('th-TH')+' เหรียญต่อชิ้น · มี '+this.management.gold.toLocaleString('th-TH')+' เหรียญ';
    form.querySelector<HTMLButtonElement>('[data-back]')!.onclick=()=>this.openPanel('shop',tab,crop);
    bindBulkQuantity(form,maximum,unitPrice,quantity=>{
      const latestPrice=price();
      if(this.coopActBusy||this.bulkPurchaseBusy||!Number.isSafeInteger(quantity)||quantity<1||quantity>maximum)return;
      if(latestPrice===undefined||this.saleSettings[saleKey]===false||this.shopPrice(latestPrice)!==unitPrice||quantity*unitPrice>this.management.gold){
        this.openPanel('shop',tab,crop);this.showPanelFeedback('ราคา จำนวน หรือสถานะการขายเปลี่ยนไป กรุณาเลือกใหม่');return;
      }
      form.querySelectorAll<HTMLInputElement|HTMLButtonElement>('button,input').forEach(control=>control.disabled=true);
      void this.purchaseBulk(id,quantity,unitPrice,name,tab,crop);
    });
  }
  private async purchaseBulk(id:string,quantity:number,unitPrice:number,name:string,tab:typeof this.shopTab,crop:typeof this.shopCrop):Promise<void>{
    if(this.bulkPurchaseBusy||this.coopActBusy||this.staffVisit||this.observingId||!this.farmReady)return;
    this.bulkPurchaseBusy=true;
    let ownsActionLock=false;
    try{
      if(!supabase){
        const inventory=id==='fishing-bait'?this.farm.inventory.harvest:this.farm.inventory.seeds;
        this.management.gold-=quantity*unitPrice;
        inventory[id]=(inventory[id]??0)+quantity;
      }else{
        await this.flushAutoSave();
        if(this.saveDirty||this.coopActBusy||!this.farmReady)throw new Error('บันทึกฟาร์มเดิมไม่สำเร็จ กรุณาลองใหม่');
        this.coopActBusy=true;ownsActionLock=true;this.bulkPurchaseInFlight=true;
        const reset=this.resetToken,revision=this.adminRevision,requestId=crypto.randomUUID();
        const send=()=>this.repository.buyBulk(id,quantity,unitPrice,requestId,revision,reset);
        let state:FarmSnapshot;
        try{state=await send();}
        catch(error){
          // SQL application errors are definitive; transport failures are not.
          // Only retry this same UUID and exact payload.
          const code=String((error as {code?:string}).code??'');
          if(code==='P0001'||code==='42501')throw error;
          try{state=await send();}
          catch(second){
            this.requireFreshFarmState('ยังยืนยันผลซื้อไม่ได้ กรุณาโหลดเกมใหม่เพื่อดูยอดจริง จะไม่หักเงินซ้ำ');
            return;
          }
        }
        if(state.resetToken!==this.resetToken){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
        if((state.adminRevision??0)<this.adminRevision||(state.bulkPurchaseRevision??0)<this.bulkPurchaseRevision){
          this.requireFreshFarmState('ข้อมูลซื้อสินค้าเปลี่ยนแล้ว กรุณาโหลดเกมใหม่');return;
        }
        this.applyAdminUpdate(state);
        if(!this.farmReady)return;
      }
      if(id!=='fishing-bait')recordTutorialAction('buy');
      this.farm.message='ซื้อ '+name+' ×'+quantity+' เรียบร้อย';
    }catch(error){
      const message=String((error as {message?:string}).message??error);
      if(message.includes('Farm reset')||message.includes('Admin update pending')){
        this.requireFreshFarmState('ข้อมูลฟาร์มเปลี่ยน กรุณาโหลดเกมใหม่ก่อนซื้อ');return;
      }
      this.farm.message=message;
    }finally{
      this.bulkPurchaseInFlight=false;this.bulkPurchaseBusy=false;
      if(ownsActionLock)this.coopActBusy=false;
      if(this.farmReady){
        this.refreshHud();
        if(this.activePanel==='shop'){this.openPanel('shop',tab,crop);this.showPanelFeedback(this.farm.message);}
        if(this.saveDirty)this.scheduleAutoSave();
      }
    }
  }
  private openSaleQuantity(content:HTMLElement,id:string,name:string,unitPrice:()=>number,sell:(quantity:number)=>void):void {
    const maximum=this.farm.productCount(id);
    if(maximum<1||this.saleSettings['product:'+id]===false)return;
    const shownPrice=unitPrice();
    content.innerHTML=`
      <form class="market-quantity">
        <div class="commerce-quantity-heading"><span class="commerce-quantity-art">${this.itemArt(id)}</span><div><small>ตลาดรับซื้อผลผลิต</small><h3></h3><p class="market-unit-price"></p></div></div>
        <label for="market-sell-quantity">จำนวนที่จะขาย</label>
        <div class="market-quantity-value"><output for="market-sell-quantity">1</output><button type="button" data-max>สูงสุด</button></div>
        <input id="market-sell-quantity" type="range" min="1" max="${maximum}" value="1" step="1">
        <div class="commerce-quantity-range"><small>1 ชิ้น</small><small>สูงสุด ${maximum.toLocaleString('th-TH')} ชิ้น</small></div>
        <p class="market-total" aria-live="polite"></p>
        <div class="market-quantity-actions"><button type="button" data-back>กลับตลาด</button><button type="submit">ยืนยันขาย</button></div>
      </form>`;
    const form=content.querySelector('form')!;
    form.querySelector('h3')!.textContent='ขาย '+name;
    form.querySelector('.market-unit-price')!.textContent=shownPrice.toLocaleString('th-TH')+' เหรียญต่อชิ้น';
    const slider=form.querySelector<HTMLInputElement>('[type=range]')!;
    const refresh=()=>{
      const quantity=Number(slider.value);
      form.querySelector('output')!.value=quantity.toLocaleString('th-TH');
      form.querySelector('.market-total')!.textContent='ได้รับ '+(quantity*shownPrice).toLocaleString('th-TH')+' เหรียญ';
    };
    slider.oninput=refresh;
    form.querySelector<HTMLButtonElement>('[data-max]')!.onclick=()=>{slider.value=slider.max;refresh();};
    form.querySelector<HTMLButtonElement>('[data-back]')!.onclick=()=>this.openPanel('market');
    form.onsubmit=event=>{
      event.preventDefault();
      if(this.coopActBusy)return;
      const quantity=Number(slider.value);
      if(this.saleSettings['product:'+id]===false || unitPrice()!==shownPrice || quantity>this.farm.productCount(id)){
        this.openPanel('market');
        this.showPanelFeedback('ราคา จำนวน หรือสถานะรับซื้อเปลี่ยนไป กรุณาเลือกใหม่');
        return;
      }
      if(!Number.isSafeInteger(quantity)||quantity<1)return;
      const before=this.management.gold;
      sell(quantity);
      this.notifyGold(this.management.gold-before);
      this.farm.message=this.management.message;
      this.refreshHud();
      this.scheduleAutoSave();
      this.openPanel('market');
      this.showPanelFeedback(this.farm.message);
    };
    refresh();
    slider.focus();
  }

  private extendCropDrag(pointer: Phaser.Input.Pointer): void {
    const drag=this.cropDrag;
    if(!drag || drag.id!==pointer.id)return;
    if(!pointer.leftButtonDown() || this.farm.activeTool!==drag.tool || this.farm.selectedSeedId!==drag.seed || this.isGameMenuOpen()){
      this.cropDrag=null;
      return;
    }
    const point=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const dx=point.x-drag.x,dy=point.y-drag.y;
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/(TILE_SIZE/4)));
    for(let i=0;i<=steps;i++){
      const at={x:drag.x+dx*i/steps,y:drag.y+dy*i/steps};
      if(drag.tool==='feed'||drag.tool==='harvest'){
        // Match the visible animal, including its head and legs, on
        // initial contact. Keep narrow sampling while sweeping over a pen.
        const animal=this.findAnimalAt(at.x,at.y,dx===0&&dy===0?36:24);
        if(animal){
          const key='animal:'+animal.id;
          if(!drag.seen.has(key)){
            drag.seen.add(key);
            this.queueAnimalInput(animal.id,drag.tool,this.selectedFeedKind);
          }
          continue;
        }
        if(drag.tool==='feed')continue;
      }
      const physical=plotAddress(at.x,at.y);
      const tile=drag.tool==='harvest'?this.visualCropAddress(at.x,at.y):physical,key=tile.x+','+tile.y;
      // When a front crop is removed immediately, the same stationary input
      // must not fall through to the crop behind it. The bottom strip is a
      // separate visual hit region from the body of the physical grid cell.
      const hitKey=drag.tool==='harvest'?'hit:'+physical.x+','+physical.y+
        (at.y>=plotPoint(physical.x,physical.y).y+10?':edge':':body'):null;
      const plot=this.farm.get(tile.x,tile.y);
      if(drag.seen.has(key)||(hitKey&&drag.seen.has(hitKey))||!this.isCropTile(tile.x,tile.y))continue;
      const eligible=drag.tool==='hoe' ? !plot?.tilled
        : !!plot && (drag.tool==='seed' ? plot.tilled && plot.plantedAt===null
        : drag.tool==='water' ? plot.plantedAt!==null && plot.wateredAt===null
        : this.farm.stage(plot,this.cropNow(plot))==='ready');
      if(!eligible)continue;
      drag.seen.add(key);if(hitKey)drag.seen.add(hitKey);
      if(drag.tool==='harvest')this.queueHarvestAt(at.x,at.y,false);
      else if(drag.tool==='water'&&this.coopOwner)this.queueWaterAt(at.x,at.y);
      else if(this.coopOwner&&(drag.tool==='hoe'||drag.tool==='seed'))this.queueFieldAt(at.x,at.y,drag.tool,drag.seed);
      else this.cropQueue.push({...at,tool:drag.tool,seed:drag.seed});
    }
    drag.x=point.x;
    drag.y=point.y;
    void this.drainCropQueue();
  }

  private visualCropAddress(x:number,y:number):{x:number;y:number}{
    const now=Date.now();
    return cropVisualAddress(x,y,(col,row)=>{const p=this.farm.get(col,row);return p?this.farm.stage(p,this.cropNow(p,now)):null;});
  }
  private queueHarvestAt(x:number,y:number,showFailure=true):void{
    const tile=this.visualCropAddress(x,y),plot=this.farm.get(tile.x,tile.y);
    if(!plot||!this.isCropTile(tile.x,tile.y)||plot.plantedAt===null||this.farm.stage(plot,this.cropNow(plot))!=='ready'){
      if(showFailure){this.farm.message='พืชยังไม่พร้อมเก็บเกี่ยว';this.refreshHud();}
      return;
    }
    if(this.coopGuest&&(plot.plantedBy??this.coopOwner)!==this.accountId){if(showFailure){this.farm.message='เก็บได้เฉพาะพืชที่ปลูกเอง';this.refreshHud();}return;}
    const target=this.coopOwner??(this.accountId&&plot.plantedBy&&plot.plantedBy!==this.accountId?this.accountId:null);
    const key=(this.coopOwner??this.accountId??'local')+':'+tile.x+','+tile.y+':'+plot.plantedAt;
    if(this.pendingHarvestKeys.has(key))return;
    if(this.cropQueue.length>=256){this.farm.message='กำลังเก็บเกี่ยวหลายต้น กรุณารอสักครู่';this.refreshHud();return;}
    const harvest:QueuedHarvest={action:'harvest',intent:{col:tile.x,row:tile.y,plantedAt:plot.plantedAt},
      room:this.coopOwner,target,account:this.accountId,reset:this.resetToken,key};
    this.pendingHarvestKeys.add(key);
    this.cropQueue.push({x,y,tool:'harvest',seed:this.farm.selectedSeedId,harvest});
    if(target){this.previewCropAction(harvest);this.farm.message='กำลังเก็บเกี่ยว · รอยืนยันผลผลิต';
      const info=this.farmHud.querySelector<HTMLElement>('.farm-info span');if(info)info.textContent=this.farm.message;}
    void this.drainCropQueue();
  }
  private harvestContext(h:QueuedHarvest):boolean{
    return this.farmReady&&!this.staffVisit&&!this.observingId&&!this.staffWalkTransition&&
      h.room===this.coopOwner&&h.account===this.accountId&&h.reset===this.resetToken;
  }
  private previewCropAction(h:QueuedHarvest):void{
    const {col,row}=h.intent;
    this.pendingCropVisuals.set(col+','+row,h);
    this.drawPlot(col,row);
    this.playActionMotion(this.player);
    this.playToolFx(h.action,col,row);
    this.playFarmEffect(h.action);
    this.updateHoveredCrop(undefined);
  }
  private queueWaterAt(x:number,y:number):void{
    const tile=plotAddress(x,y),plot=this.farm.get(tile.x,tile.y);
    if(!this.coopOwner||!plot||!this.isCropTile(tile.x,tile.y)||plot.plantedAt===null||plot.wateredAt!==null)return;
    if(this.coopGuest&&(plot.plantedBy??this.coopOwner)!==this.accountId){
      this.farm.message='รดน้ำได้เฉพาะพืชที่ปลูกเอง';this.refreshHud();return;
    }
    const key=this.coopOwner+':'+tile.x+','+tile.y+':'+plot.plantedAt+':water';
    if(this.pendingHarvestKeys.has(key)||this.cropQueue.length>=256)return;
    const h:QueuedHarvest={action:'water',intent:{col:tile.x,row:tile.y,plantedAt:plot.plantedAt},
      room:this.coopOwner,target:this.coopOwner,account:this.accountId,reset:this.resetToken,key};
    this.pendingHarvestKeys.add(key);
    this.cropQueue.push({x,y,tool:'water',seed:this.farm.selectedSeedId,harvest:h});
    this.previewCropAction(h);
    void this.drainCropQueue();
  }
  private finishHarvest(h:QueuedHarvest):void{
    this.pendingHarvestKeys.delete(h.key);
    const {col,row}=h.intent,key=col+','+row;
    if(this.pendingCropVisuals.get(key)===h){
      this.pendingCropVisuals.delete(key);
      if(this.harvestContext(h)){this.drawPlot(col,row);this.updateHoveredCrop(undefined);}
    }
  }
  private clearCropPreviews():void{
    const fields=[...this.pendingFields.values()];this.pendingFields.clear();for(const f of fields)this.drawPlot(f.col,f.row);
    const old=[...this.pendingCropVisuals.values()];
    this.pendingCropVisuals.clear();
    for(const h of old)if(this.harvestContext(h))this.drawPlot(h.intent.col,h.intent.row);
  }
  private queueFieldAt(x:number,y:number,action:'hoe'|'seed',seed=this.farm.selectedSeedId):void{
    if(!this.coopOwner||!this.farmReady||this.cropQueue.length>=256)return;
    const tile=plotAddress(x,y),key=tile.x+','+tile.y,plot=this.farm.get(tile.x,tile.y);
    if(!this.isCropTile(tile.x,tile.y)||this.pendingFields.has(key))return;
    if(action==='hoe'?!!plot?.tilled:!plot?.tilled||plot.plantedAt!==null)return;
    const hoe=this.farm.hoeId;
    let reserved=0;
    for(const pending of this.pendingFields.values())if(pending.action===action&&(action==='hoe'?pending.hoe===hoe:pending.seed===seed))reserved++;
    if(action==='hoe'?this.farm.hoeCharges[hoe]<=reserved:this.farm.seedCount(seed)<=reserved){
      this.farm.message=action==='hoe'?'จอบใช้งานหมดแล้ว':'เมล็ดไม่พอ';this.refreshHud();return;
    }
    const field:QueuedField={action,col:tile.x,row:tile.y,seed,hoe,room:this.coopOwner,account:this.accountId,reset:this.resetToken,key};
    this.pendingFields.set(key,field);this.cropQueue.push({x,y,tool:action,seed,field});
    this.drawPlot(tile.x,tile.y);this.playActionMotion(this.player);this.playToolFx(action,tile.x,tile.y);this.playFarmEffect(action);
    void this.drainCropQueue();
  }
  private fieldContext(f:QueuedField):boolean{
    return this.farmReady&&!this.staffVisit&&!this.observingId&&!this.staffWalkTransition&&this.coopOwner===f.room&&this.accountId===f.account&&this.resetToken===f.reset;
  }
  private sameField(a:QueuedField,b?:QueuedField):boolean{
    return !!b&&a.room===b.room&&a.account===b.account&&a.reset===b.reset&&a.action===b.action&&(a.action==='hoe'?a.hoe===b.hoe:a.seed===b.seed);
  }
  private finishField(f:QueuedField):void{
    if(this.pendingFields.get(f.key)!==f)return;
    this.pendingFields.delete(f.key);if(this.fieldContext(f))this.drawPlot(f.col,f.row);
  }
  private async runFieldBatch(batch:QueuedField[]):Promise<void>{
    const first=batch[0]!;this.coopActBusy=true;
    try{
      const result=await this.repository.fieldBatch(first.room,first.action,batch.map(({col,row})=>({col,row})),first.seed,first.hoe,first.reset);
      if(!this.fieldContext(first))return;
      if(result.actor.resetToken!==this.resetToken){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
      this.serverGrowthClock.observe(result.serverNow);
      const revision=result.actor.adminRevision??0;
      if(revision>=this.adminRevision){
        this.applyAdminUpdate(result.actor);
        this.applySharedPlots(result.plots,this.plotRevisionOf(result.plotRevision));
        this.applyPlotQuota(result.quota);
      }
      if(result.applied.length){
        recordTutorialAction(first.action,first.action==='seed'&&result.applied.some(t=>this.farm.get(t.col,t.row)?.wateredAt!=null));
        if(this.coopChannel&&this.hasOtherCoopPeers()&&!(this.staff&&this.staffHidden))
          void this.coopChannel.send({type:'broadcast',event:'field-batch',payload:{id:this.coopId,tool:first.action,tiles:result.applied}});
      }
      this.farm.message=(first.action==='hoe'?'พรวนดิน ':'ปลูกเมล็ด ')+result.applied.length+' ช่อง'+(result.skipped.length?' · ข้าม '+result.skipped.length+' ช่อง':'');
      if(result.skipped.some(t=>t.reason==='quota'))this.farm.message+=' · ถึงจำนวนแปลงสูงสุด';
      if(result.skipped.some(t=>t.reason==='no_seeds'))this.farm.message+=' · เมล็ดไม่พอ';
      if(result.skipped.some(t=>t.reason==='no_charges'))this.farm.message+=' · จอบใช้งานหมดแล้ว';
      this.refreshHud();
    }catch(error){
      const message=String((error as {message?:string}).message??error),code=String((error as {code?:string}).code??'');
      if(message.includes('Farm reset'))this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');
      else if(/^(P0001|42501|22[0-9A-Z]{3}|PGRST20[0-9])$/.test(code)){this.farm.message='ทำรายการไม่สำเร็จ · '+message;this.refreshHud();}
      else if(this.fieldContext(first))this.requireFreshFarmState('ยืนยันสถานะการปลูกหรือพรวนดินไม่ได้ กรุณาโหลดเกมใหม่');
    }finally{
      this.coopActBusy=false;for(const f of batch)this.finishField(f);
      if(this.farmReady&&this.saveDirty)this.scheduleAutoSave();
    }
  }
  private sameHarvestGroup(a:QueuedHarvest,b?:QueuedHarvest):boolean{
    return !!b&&a.action===b.action&&a.room===b.room&&a.target===b.target&&a.account===b.account&&a.reset===b.reset;
  }
  private harvestLocal(h:QueuedHarvest):void{
    const {col,row,plantedAt}=h.intent;
    const plot=this.farm.get(col,row);
    if(!plot||plot.plantedAt!==plantedAt)return;
    const before={...this.farm.inventory.harvest};
    if(this.farm.harvestPlot(col,row,Date.now())){
      recordTutorialAction('harvest');
      this.broadcastAction('harvest',col,row);this.playToolFx('harvest',col,row);
      this.playFarmEffect('harvest');this.notifyItems(before);this.drawPlot(col,row);this.scheduleAutoSave();
    }
    this.refreshHud();this.updateHoveredCrop(undefined);
  }
  private async runHarvestBatch(batch:QueuedHarvest[]):Promise<void>{
    const first=batch[0]!;
    this.coopActBusy=true;this.harvestInFlight=true;
    let ambiguous=false;
    try{
      // Repeating the same immutable plant identities is idempotent. Only
      // retry an ambiguous transport error, never a definite SQL rejection.
      let result:Awaited<ReturnType<FarmRepository['harvestBatch']>>;
      try{result=await this.repository.harvestBatch(first.target!,batch.map(h=>h.intent),first.reset);}
      catch(error){
        const code=String((error as {code?:string}).code??'');
        if(/^(P0001|42501|22[0-9A-Z]{3}|PGRST20[0-9])$/.test(code))throw error;
        ambiguous=true;
        if(!this.harvestContext(first))return;
        result=await this.repository.harvestBatch(first.target!,batch.map(h=>h.intent),first.reset);
      }
      if(!this.harvestContext(first))return;
      if(result.actor.resetToken!==this.resetToken){this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');return;}
      this.serverGrowthClock.observe(result.serverNow);
      const revision=result.actor.adminRevision??0;
      this.applyAdminUpdate(result.actor);
      if(!this.farmReady)return;
      if(revision>=this.adminRevision)this.applySharedPlots(result.plots,this.plotRevisionOf(result.plotRevision??result.actor.plotRevision));
      if(result.harvested.length){
        if(result.harvested.some(tile=>tile.quantity>0))recordTutorialAction('harvest');
        // Local visual and sound feedback was already shown when input was accepted.
        if(this.coopChannel&&this.hasOtherCoopPeers()&&!(this.staff&&this.staffHidden))
          void this.coopChannel.send({type:'broadcast',event:'harvest-batch',payload:{id:this.coopId,
            tiles:result.harvested.map(({col,row})=>({col,row}))}});
      }
      const total=result.harvested.reduce((sum,tile)=>sum+tile.quantity,0);
      this.farm.message=result.harvested.length
        ?'เก็บเกี่ยว '+result.harvested.length+' ต้น · ผลผลิต +'+total+(result.skipped.length?' · ข้าม '+result.skipped.length+' ต้น':'')
        :result.skipped.some(tile=>tile.reason==='not_ready')?'ผักยังสุกไม่เต็มที่ รออีกสักครู่แล้วลองใหม่':result.skipped.some(tile=>tile.reason==='not_owner')?'เก็บได้เฉพาะพืชที่ปลูกเอง':'ไม่มีพืชพร้อมเก็บ หรือเก็บไปแล้ว';
      this.refreshHud();
    }catch(error){
      const message=String((error as {message?:string}).message??error);
      const code=String((error as {code?:string}).code??'');
      if(message.includes('Farm reset'))this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');
      else if(!ambiguous&&/^(P0001|42501|22[0-9A-Z]{3}|PGRST20[0-9])$/.test(code)){
        this.farm.message='เก็บเกี่ยวไม่สำเร็จ · '+message;this.refreshHud();
      }else if(this.harvestContext(first)){
        // If both transport attempts failed the server may have committed.
        // Block stale autosaves until the player reloads authoritative state.
        this.requireFreshFarmState('ยังยืนยันผลเก็บเกี่ยวไม่ได้ กรุณาโหลดเกมใหม่ ข้อมูลบนเซิร์ฟเวอร์ยังปลอดภัย');
      }
    }finally{
      this.harvestInFlight=false;this.coopActBusy=false;
      for(const h of batch)this.finishHarvest(h);
      if(this.farmReady&&this.saveDirty)this.scheduleAutoSave();
    }
  }
  private async runWaterBatch(batch:QueuedHarvest[]):Promise<void>{
    const first=batch[0]!;
    this.coopActBusy=true;
    try{
      let result:Awaited<ReturnType<FarmRepository['waterBatch']>>;
      try{result=await this.repository.waterBatch(first.target!,batch.map(h=>h.intent),first.reset);}
      catch(error){
        const code=String((error as {code?:string}).code??'');
        if(/^(P0001|42501|22[0-9A-Z]{3}|PGRST20[0-9])$/.test(code))throw error;
        if(!this.harvestContext(first))return;
        result=await this.repository.waterBatch(first.target!,batch.map(h=>h.intent),first.reset);
      }
      if(!this.harvestContext(first))return;
      this.applySharedPlots(result.plots,this.plotRevisionOf(result.plotRevision));
      if(result.watered.length)recordTutorialAction('water');
      this.farm.message='รดน้ำ '+result.watered.length+' ต้น'+(result.skipped.length?' · ข้าม '+result.skipped.length+' ต้น':'');
      this.refreshHud();
    }catch(error){
      if(!this.harvestContext(first))return;
      const message=String((error as {message?:string}).message??error);
      if(message.includes('Farm reset'))this.requireFreshFarmState('ฟาร์มถูกรีเซ็ต กรุณาโหลดเกมใหม่');
      else{
        const latest=await this.repository.visitFarm(first.target!).catch(()=>null);
        if(this.harvestContext(first)&&latest)this.applySharedPlots(latest.plots,this.plotRevisionOf(latest.plotRevision));
        this.farm.message='รดน้ำไม่สำเร็จ · '+message;this.refreshHud();
        if(!latest)this.requireFreshFarmState('ยังยืนยันผลรดน้ำไม่ได้ กรุณาโหลดเกมใหม่');
      }
    }finally{
      this.coopActBusy=false;
      for(const h of batch)this.finishHarvest(h);
      if(this.farmReady&&this.saveDirty)this.scheduleAutoSave();
    }
  }
  private async drainCropQueue(): Promise<void> {
    if(this.drainingCrops)return;
    this.drainingCrops=true;
    const pause=(ms:number)=>new Promise<void>(resolve=>window.setTimeout(resolve,ms));
    try{
      while(this.cropQueue.length){
        const next=this.cropQueue[0]!;
        const h=next.harvest;
        if(!this.farmReady||this.staffVisit||this.observingId){
          this.clearCropPreviews();this.cropQueue=[];this.pendingHarvestKeys.clear();break;
        }
        if(next.field){
          const f=next.field;
          if(!this.fieldContext(f)){this.cropQueue.shift();this.finishField(f);continue;}
          if(this.coopActBusy||this.penPurchaseBusy){await pause(70);continue;}
          let count=0;
          for(const item of this.cropQueue){if(!this.sameField(f,item.field)||count>=HARVEST_BATCH_SIZE)break;count++;}
          if(count<HARVEST_BATCH_SIZE)await pause(HARVEST_BATCH_WINDOW_MS);
          if(this.cropQueue[0]!==next||!this.fieldContext(f)||this.coopActBusy||this.penPurchaseBusy)continue;
          await this.flushAutoSave();
          if(this.cropQueue[0]!==next||!this.fieldContext(f)||this.coopActBusy||this.penPurchaseBusy)continue;
          if(this.saveDirty){await pause(1200);continue;}
          const batch:QueuedField[]=[];
          while(this.cropQueue.length&&batch.length<HARVEST_BATCH_SIZE&&this.sameField(f,this.cropQueue[0]!.field))batch.push(this.cropQueue.shift()!.field!);
          await this.runFieldBatch(batch);continue;
        }
        if(h){
          if(!this.harvestContext(h)){this.cropQueue.shift();this.finishHarvest(h);continue;}
          // No dropping accepted inputs while another action/save is in flight.
          if(this.coopActBusy||this.penPurchaseBusy){await pause(70);continue;}
          if(!h.target){
            this.cropQueue.shift();this.harvestLocal(h);this.finishHarvest(h);continue;
          }
          let count=0;
          for(const item of this.cropQueue){if(!this.sameHarvestGroup(h,item.harvest)||count>=HARVEST_BATCH_SIZE)break;count++;}
          if(count<HARVEST_BATCH_SIZE)await pause(HARVEST_BATCH_WINDOW_MS);
          if(this.cropQueue[0]!==next||!this.harvestContext(h))continue;
          if(this.coopActBusy||this.penPurchaseBusy)continue;
          await this.flushAutoSave();
          if(this.cropQueue[0]!==next||!this.harvestContext(h))continue;
          if(this.saveDirty){await pause(1200);continue;}
          if(this.coopActBusy||this.penPurchaseBusy)continue;
          const batch:QueuedHarvest[]=[];
          while(this.cropQueue.length&&batch.length<HARVEST_BATCH_SIZE&&this.sameHarvestGroup(h,this.cropQueue[0]!.harvest)){
            const item=this.cropQueue.shift()!;batch.push(item.harvest!);
          }
          if(h.action==='water')await this.runWaterBatch(batch);
          else await this.runHarvestBatch(batch);
          continue;
        }
        if(next.animalId!==undefined&&(next.tool==='feed'||next.tool==='harvest')){
          if(next.animalRoom!==this.coopOwner||next.animalAccount!==this.accountId||next.animalReset!==this.resetToken){
            this.cropQueue.shift();continue;
          }
          if(this.animalActionBlocked()){await pause(70);continue;}
          this.cropQueue.shift();
          this.useAnimal(next.animalId,next.tool,next.feed);
          continue;
        }
        // Retain the established order for other tools. Do not discard later
        // captured harvest intents just because a tool or seed changed.
        if(this.farm.activeTool!==next.tool||this.farm.selectedSeedId!==next.seed||this.isGameMenuOpen()){
          this.cropQueue.shift();continue;
        }
        if(this.coopActBusy||this.penPurchaseBusy){await pause(70);continue;}
        this.cropQueue.shift();
        await this.useTool(undefined,next);
      }
    }finally{this.drainingCrops=false;}
  }

  private async useTool(pointer?: Pick<Phaser.Input.Pointer,'x'|'y'>, worldPoint?: {x:number;y:number}): Promise<void> {
    if(this.seedGiftPreparing||this.seedGiftLocked||this.isGameMenuOpen()||this.observingId||this.staffVisit||this.farm.activeTool==='fish')return;
    if(!this.farmReady){this.farm.message='กำลังโหลดฟาร์ม กรุณารอสักครู่';this.refreshHud();return;}
    const at = worldPoint ?? (pointer ? this.cameras.main.getWorldPoint(pointer.x,pointer.y) : this.position);
    if(this.farm.activeTool==='harvest'){
      const animal=!worldPoint?this.findAnimalAt(at.x,at.y,pointer?54:78):undefined;
      if(animal){
        this.queueAnimalInput(animal.id,'harvest');
      }else this.queueHarvestAt(at.x,at.y);
      return;
    }
    if(this.coopOwner&&this.farm.activeTool==='water'){this.queueWaterAt(at.x,at.y);return;}
    if(this.coopOwner&&(this.farm.activeTool==='hoe'||this.farm.activeTool==='seed')){
      this.queueFieldAt(at.x,at.y,this.farm.activeTool);return;
    }
    if(this.coopOwner&&this.farm.activeTool!=='feed'){
      const tile=plotAddress(at.x,at.y),tool=this.farm.activeTool;
      if(!this.isCropTile(tile.x,tile.y)||!['hoe','seed','water','harvest','steal'].includes(tool))return;
      await this.performCoopAction(this.coopOwner,tool,tile.x,tile.y);
      return;
    }
    const localTile=plotAddress(at.x,at.y);
    const planter=this.farm.get(localTile.x,localTile.y)?.plantedBy;
    if(this.accountId&&planter&&planter!==this.accountId&&['harvest','steal'].includes(this.farm.activeTool)){
      void this.performCoopAction(this.accountId,this.farm.activeTool,localTile.x,localTile.y);
      return;
    }
    if(this.farm.activeTool==='steal')return;
    if(this.farm.activeTool==='feed'){this.interactWithAnimal(at.x,at.y,'feed',pointer!==undefined);return;}
    const tile = plotAddress(at.x,at.y);
    if(!this.isCropTile(tile.x,tile.y)){this.farm.message='ใช้เครื่องมือปลูกได้เฉพาะในเขตแปลงผัก';this.refreshHud();return;}
    const counts={...this.farm.inventory.harvest};
    const tool=this.farm.activeTool;
    if(supabase&&(tool==='hoe'||tool==='seed')){
      if(!this.accountId){try{this.accountId=await this.repository.userId();}catch{this.farm.message='กำลังตรวจสอบบัญชี กรุณาลองใหม่';this.refreshHud();return;}}
      const room=this.coopOwner,epoch=this.quotaEpoch;
      if(!this.quotaReady&&!(await this.refreshPlotQuota())){
        this.farm.message='ตรวจโควตาพื้นที่ไม่สำเร็จ กรุณาลองใหม่';this.refreshHud();return;
      }
      const q=this.farm.totalUsage(this.accountId);
      const remote=tool==='hoe'?this.farm.otherTilled:this.farm.otherPlanted;
      const used=tool==='hoe'?q.tilled:q.planted;
      if(remote>0&&used>=this.farm.plotLimit&&Date.now()-this.quotaCheckedAt>=1500)await this.refreshPlotQuota(true);
      if(!this.farmReady||this.coopOwner!==room||this.quotaEpoch!==epoch||this.farm.activeTool!==tool||this.coopActBusy)return;
    }
    if(this.farm.use(tile.x,tile.y,Date.now(),this.accountId ?? undefined)){
      if(tool==='hoe'||tool==='seed'||tool==='water')recordTutorialAction(tool,tool==='seed'&&this.farm.get(tile.x,tile.y)?.wateredAt!=null);
      this.broadcastAction(tool,tile.x,tile.y);
      this.playToolFx(tool,tile.x,tile.y);
      this.playFarmEffect(tool);
      this.notifyItems(counts);
      this.drawPlot(tile.x,tile.y);
      this.scheduleAutoSave();
    }
    this.refreshHud();
    this.updateHoveredCrop(pointer);
  }

  private async performCoopAction(target:string,tool:Tool,col:number,row:number):Promise<void>{
    if(this.coopActBusy)return;
    const room=this.coopOwner;
    await this.flushAutoSave();
    if(this.saveDirty||this.coopActBusy||this.coopOwner!==room)return;
    this.coopActBusy=true;
    const before={...this.farm.inventory.harvest};
    try{
      const {actor,plots,quota,plotRevision}=await this.repository.act(target,tool,col,row,tool==='steal'?this.selectedThief:this.farm.selectedSeedId,this.farm.hoeId);
      if(this.coopOwner!==room)return;
      if(actor.seedInventory)this.farm.inventory.seeds={...actor.seedInventory};
      if(actor.harvestInventory)this.farm.inventory.harvest={...actor.harvestInventory};
      if(tool==='steal'&&this.farm.productCount('crop-thief-'+this.selectedThief)<1){this.farm.activeTool='harvest';this.scheduleAutoSave();}
      if(actor.hoeCharges){this.farm.hoeCharges={stone:actor.hoeCharges.stone??0,iron:actor.hoeCharges.iron??0,diamond:actor.hoeCharges.diamond??0};this.farm.hoeUses=this.farm.hoeCharges[this.farm.hoeId];}
      if(quota&&Number.isInteger(quota.otherTilled)&&Number.isInteger(quota.otherPlanted))this.applyPlotQuota(quota);
      this.applySharedPlots(plots,this.plotRevisionOf(plotRevision??(!this.coopGuest?actor.plotRevision:undefined)));this.notifyItems(before);
      if(tool==='hoe'||tool==='seed'||tool==='water')recordTutorialAction(tool,tool==='seed'&&this.farm.get(col,row)?.wateredAt!=null);
      this.playActionMotion(this.player);this.playToolFx(tool,col,row);this.playFarmEffect(tool);
      if(this.coopChannel&&!(this.staff&&this.staffHidden))void this.coopChannel.send({type:'broadcast',event:'action',payload:{id:this.coopId,tool,col,row}});
      this.farm.message=tool==='harvest'&& !Object.entries(this.farm.inventory.harvest).some(([id,count])=>count>(before[id]??0))?'เก็บพืชของเพื่อนแล้ว · ไม่ได้รับผลผลิต':'ทำรายการแล้ว';this.refreshHud();
    }catch(error){this.farm.message=error instanceof Error?error.message:String((error as {message?:string}).message??error);this.refreshHud();
      if(this.farm.message.includes('รวมทุกฟาร์ม'))void this.refreshPlotQuota(true);}
    finally{this.coopActBusy=false;if(this.saveDirty)this.scheduleAutoSave();}
  }

  private hasOtherCoopPeers():boolean{
    return !!this.coopChannel&&Object.values(this.coopChannel.presenceState<{playerId?:string}>()).some(group=>group.some(p=>p.playerId&&p.playerId!==this.coopId));
  }
  private broadcastAction(tool:Tool,col:number,row:number):void{
    this.playActionMotion(this.player);
    if(this.coopChannel&&!(this.staff&&this.staffHidden))void this.coopChannel.send({type:'broadcast',event:'action',payload:{id:this.coopId,tool,col,row}});
  }
  private playActionMotion(sprite:Phaser.GameObjects.Sprite):void {
    if(isNewPremiumOutfit(sprite.texture.key))this.outfitActions.set(sprite,this.time.now+240);
    this.tweens.killTweensOf(sprite);sprite.setAlpha(1).setRotation(0);
    this.tweens.add({targets:sprite,rotation:0.10,duration:120,yoyo:true,onComplete:()=>sprite.setRotation(0)});
  }
  private playFarmEffect(tool:Tool):void {
    if(tool==='hoe'||tool==='seed'||tool==='water'||tool==='harvest')this.farmAudio.play(tool);
  }

  private playToolFx(tool:Tool,col:number,row:number):void {
    if(tool==='water'){this.playWateringFx(col,row);return;}
    if(tool!=='seed'&&tool!=='harvest'&&tool!=='steal')return;
    const p=plotPoint(col,row),fx=this.add.text(p.x,p.y-8,tool==='seed'?'🌱':'✨',{fontSize:'18px'}).setOrigin(.5).setDepth(p.y+30);
    this.tweens.add({targets:fx,y:p.y-30,alpha:0,duration:500,onComplete:()=>fx.destroy()});
  }
  private showReward(icon:string,text:string):void{
    const toast=document.createElement('div');
    toast.innerHTML=icon;
    const label=document.createElement('span');label.textContent=text;toast.append(label);
    document.querySelector('#item-notices')!.append(toast);
    window.setTimeout(()=>toast.remove(),2200);
  }
  private notifyGold(delta:number):void{
    if(delta)this.showReward('🪙',(delta>0?'+':'−')+Math.abs(delta).toLocaleString('th-TH')+' เหรียญ');
  }
  private notifyItems(before:Record<string,number>):void{
    const names:Record<string,string>={...FISHING_ITEMS,[SANTA_HAT]:'Santa hat',...Object.fromEntries(CROPS.map(c=>[c.id,c.name])),...fashionNames,egg:'ไข่',bacon:'เบคอน',milk:'นมวัว','chicken-feed':'อาหารไก่','pig-feed':'อาหารหมู','cow-feed':'อาหารวัว'};
    for(const [id,count] of Object.entries(this.farm.inventory.harvest)){
      const delta=count-(before[id]??0);
      if(delta>0){
        const thief=CROPS.find(c=>id==='crop-thief-'+c.id);
        this.showReward(thief?'🧤':Object.hasOwn(FASHION_EFFECTS,id)?FASHION_EFFECTS[id as WingId].icon:this.itemArt(id),'+'+delta+' '+(thief?'ที่ขโมย'+thief.name:names[id]??id));
      }
    }
  }

  private applyAdminUpdate(snapshot:FarmSnapshot):boolean{
    const revision=snapshot.adminRevision??0;
    if(snapshot.saveSource==='house-upgrade'){
      if(revision<=this.adminRevision||this.housePurchaseInFlight)return true;
      if(this.saveDirty||this.savePromise||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId){this.requireFreshFarmState();return true;}
      this.restore({...snapshot,player:{...this.position}});this.houseMenuRender?.();return true;
    }
    const giftRevision=snapshot.seedGiftRevision??0;
    if(giftRevision<this.seedGiftRevision)return true;
    if(giftRevision>this.seedGiftRevision){if(!this.reconcileSeedGift(snapshot))this.requireFreshFarmState('ข้อมูลส่งเมล็ดบนเซิร์ฟเวอร์เปลี่ยนแล้ว กรุณาโหลดเกมใหม่');return true;}
    const gachaSource=snapshot.saveSource==='fashion-gacha';
    if(gachaSource&&this.gachaInFlight&&revision>this.adminRevision){
      this.gachaHiddenItem=GACHA_FASHION_IDS.find(id=>Number(snapshot.harvestInventory?.[id]??0)>this.farm.productCount(id))??this.gachaHiddenItem;
    }
    if(gachaSource&&revision>this.adminRevision&&!this.gachaInFlight){
      if(this.saveDirty||this.savePromise||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId){this.requireFreshFarmState('ได้รับแฟชั่นจากที่อื่น กรุณาโหลดฟาร์มใหม่');return true;}
      this.restore({...snapshot,player:{...this.position}});if(this.activePanel)this.openPanel(this.activePanel);return true;
    }
    const newBulk=(snapshot.bulkPurchaseRevision??0)>this.bulkPurchaseRevision;
    const bulkSource=snapshot.saveSource==='bulk-purchase';
    if(newBulk&&!this.bulkPurchaseInFlight){
      if(revision<this.adminRevision||this.saveDirty||this.savePromise||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId){
        this.requireFreshFarmState('ข้อมูลซื้อสินค้าบนเซิร์ฟเวอร์เปลี่ยนแล้ว กรุณาโหลดเกมใหม่เพื่อป้องกันเซฟทับ');return true;
      }
      this.restore({...snapshot,player:{...this.position}});
      this.authStatus.textContent='ได้รับข้อมูลซื้อสินค้าล่าสุดจากเซิร์ฟเวอร์แล้ว';
      if(this.activePanel)this.openPanel(this.activePanel);
      return true;
    }
    if(newBulk)this.bulkPurchaseRevision=snapshot.bulkPurchaseRevision??0;
    const penSource=snapshot.saveSource==='admin-pen';
    const harvestSource=snapshot.saveSource==='coop-harvest';
    const santaSource=snapshot.saveSource==='santa-reward';
    const incomingHarvestRevision=snapshot.harvestRevision??0;
    const newHarvest=incomingHarvestRevision>this.harvestRevision;
    if(revision<=this.adminRevision&&!newHarvest&&!newBulk)return snapshot.saveSource==='admin'||snapshot.saveSource==='admin-gold'||snapshot.saveSource==='fishing'||penSource||harvestSource||bulkSource||santaSource||gachaSource||snapshot.saveSource==='seed-gift';
    if(newHarvest&&!this.harvestInFlight){
      if(revision<this.adminRevision||this.saveDirty||this.savePromise||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId){
        this.requireFreshFarmState('ข้อมูลเก็บเกี่ยวบนเซิร์ฟเวอร์เปลี่ยนแล้ว กรุณาโหลดเกมใหม่เพื่อป้องกันเซฟทับ');return true;
      }
      this.restore({...snapshot,player:{...this.position}});
      this.authStatus.textContent='ได้รับข้อมูลเก็บเกี่ยวล่าสุดจากเซิร์ฟเวอร์แล้ว';
      if(this.activePanel)this.openPanel(this.activePanel);
      return true;
    }
    if(newHarvest&&revision<this.adminRevision){this.requireFreshFarmState('ข้อมูลเก็บเกี่ยวใหม่กว่าที่แสดง กรุณาโหลดเกมใหม่');return true;}
    if(newHarvest){
      this.harvestRevision=incomingHarvestRevision;
      if(this.coopGuest&&this.ownSnapshot){if(this.plotRevisionOf(snapshot.plotRevision)>=this.plotRevisionOf(this.ownSnapshot.plotRevision)){this.ownSnapshot.plots=snapshot.plots;this.ownSnapshot.plotRevision=snapshot.plotRevision;}}
      else if(!this.staffVisit&&!this.observingId)this.applySharedPlots(snapshot.plots,this.plotRevisionOf(snapshot.plotRevision));
    }
    const incomingPens=this.penFlags(snapshot);
    const penChanged=(['chicken','pig','cow'] as const).some(kind=>incomingPens[kind]!==this.management.animalZonesUnlocked[kind]);
    if((penSource||penChanged)&&!this.penPurchaseInFlight){
      if(this.saveDirty||this.savePromise||this.coopActBusy||this.coopGuest||this.staffVisit||this.observingId){
        this.requireFreshFarmState();return true;
      }
      // A clean tab can safely adopt the entire server snapshot without changing
      // its camera/position. A dirty tab must not overwrite newer server progress.
      this.restore({...snapshot,player:{...this.position}});
      this.authStatus.textContent='ได้รับสถานะคอกล่าสุดจากเซิร์ฟเวอร์แล้ว';
      if(this.activePanel)this.openPanel(this.activePanel);
      return true;
    }
    if(penSource||penChanged)this.management.animalZonesUnlocked=incomingPens;
    const full=revision!==this.adminRevision+1||!['admin','admin-gold'].includes(snapshot.saveSource??'');
    this.adminRevision=revision;
    this.updateSpecialState(snapshot);
    if(full||snapshot.saveSource==='admin-gold'){
      const delta=snapshot.gold-this.management.gold;
      this.management.gold=snapshot.gold;this.notifyGold(delta);
    }
    const [kind,id]=snapshot.adminItem?.split(':')??[];
    const previous={...this.farm.inventory.harvest};
    for(const [key,count] of Object.entries(snapshot.harvestInventory??{})){
      if(full||(kind==='item'&&id===key))this.farm.inventory.harvest[key]=count;
    }
    // An authoritative removal may omit the item instead of returning zero.
    // Never leave a selected cosmetic visually equipped without its server inventory.
    if(snapshot.harvestInventory)for(const slot of FASHION_SLOTS){
      const item=this.equippedFashion[slot];
      if(item&&(full||kind==='item'&&id===item)&&!Object.hasOwn(snapshot.harvestInventory,item))this.farm.inventory.harvest[item]=0;
    }
    this.equippedFashion=this.ownedFashion();
    if(!(gachaSource&&this.gachaInFlight))this.notifyItems(previous);
    for(const [key,count] of Object.entries(snapshot.seedInventory??{})){
      if(!full&&(kind!=='seed'||id!==key))continue;
      const delta=count-this.farm.seedCount(key);
      this.farm.inventory.seeds[key]=count;
      const seed=this.farm.seedVariants().find(s=>s.id===key);
      if(delta>0&&seed)this.showReward(this.itemArt(seed.cropId),`+${delta} เมล็ด${cropName(seed.cropId)} Lv.${seed.level}`);
    }
    for(const hoe of ['stone','iron','diamond'] as const){
      const charge=snapshot.hoeCharges?.[hoe];
      if(charge===undefined||(!full&&(kind!=='hoe'||id!==hoe)))continue;
      const delta=charge-this.farm.hoeCharges[hoe];
      this.farm.hoeCharges[hoe]=charge;
      if(snapshot.hoeInventory?.includes(hoe)&&!this.farm.hoeInventory.includes(hoe))this.farm.hoeInventory.push(hoe);
      if(this.farm.hoeId===hoe)this.farm.hoeUses=charge;
      if(delta>0)this.showReward(this.itemArt('hoe-'+hoe),HOES[hoe].name+' +'+delta+' ครั้ง');
    }
    this.refreshHud();
    if(this.activePanel&&(snapshot.saveSource!=='fishing'||this.activePanel==='inventory'))this.openPanel(this.activePanel);
    return true;
  }

  private animalActionBlocked():boolean {
    return this.coopActBusy||this.penPurchaseBusy||this.bulkPurchaseBusy;
  }

  private queueAnimalInput(id:number,action:'feed'|'harvest',feed=this.selectedFeedKind):boolean {
    if(!this.farmReady||this.staffWalkTransition||this.staffVisit||this.observingId)return false;
    if(!this.management.animals.some(animal=>animal.id===id))return false;
    // Personal feeding/collection is local. Let it respond in the same
    // frame unless an authoritative inventory mutation is in flight. Never
    // change inventory during such an RPC or permit duplicates in its queue.
    if(!this.animalActionBlocked()&&!this.cropQueue.some(item=>item.animalId===id))
      return this.useAnimal(id,action,feed);
    if(this.cropQueue.some(item=>item.animalId===id&&item.tool===action&&
      (action==='harvest'||item.feed===feed)))return true;
    if(this.cropQueue.length>=256)return false;
    this.cropQueue.push({x:0,y:0,tool:action,seed:this.farm.selectedSeedId,animalId:id,feed,
      animalRoom:this.coopOwner,animalAccount:this.accountId,animalReset:this.resetToken});
    void this.drainCropQueue();
    return true;
  }

  private interactWithAnimal(x:number,y:number,action:'feed'|'harvest',clicked:boolean):boolean {
    const target=this.findAnimalAt(x,y,clicked?54:78);
    if(!target){
      if(action==='feed'){this.farm.message='เดินเข้าใกล้สัตว์ในคอกแล้วคลิกเพื่อให้อาหาร';this.refreshHud();}
      return action==='feed';
    }
    return this.queueAnimalInput(target.id,action);
  }

  private findAnimalAt(x:number,y:number,range:number):{id:number;distance:number}|undefined {
    let target:{id:number;distance:number}|undefined;
    for(const [id,view] of this.animalViews){const distance=Phaser.Math.Distance.Between(x,y,view.x,view.y);if(distance<=range&&(!target||distance<target.distance))target={id,distance};}
    return target;
  }

  private useAnimal(id:number,action:'feed'|'harvest',feed=this.selectedFeedKind):boolean {
    if(this.animalActionBlocked()||!this.farmReady||!this.management.animals.some(animal=>animal.id===id))return false;
    const counts={...this.farm.inventory.harvest};
    const success=action==='feed'?this.management.feedAnimal(this.farm.inventory,id,feed):this.management.collectAnimal(id,Date.now(),this.farm.inventory);
    if(success){
      this.farmAudio.play(action==='feed'?'feed':'animal');
      const view=this.animalViews.get(id);
      if(view){
        const fx=this.add.text(view.x,view.y-18,action==='feed'?'🌾':'✨',{fontSize:'18px'}).setOrigin(.5).setDepth(view.y+40);
        this.tweens.add({targets:fx,y:view.y-42,alpha:0,scale:1.2,duration:700,ease:'Sine.Out',onComplete:()=>fx.destroy()});}
    }
    this.notifyItems(counts);this.farm.message=this.management.message;this.refreshHud();
    // Rejected feed/collect attempts are not state changes; avoid a full
    // database write for already-fed animals or empty inventory.
    if(success)this.scheduleAutoSave();
    this.updateHoveredCrop(undefined);
    return true;
  }

  private updateHoveredCrop(pointer: Pick<Phaser.Input.Pointer,'x'|'y'> | undefined): void {
    const tooltip=document.querySelector<HTMLElement>('#crop-tooltip');if(!tooltip)return;
    if(!pointer){if(this.hoveredAnimal!==null){this.renderAnimalTooltip(tooltip,Date.now());return;}this.renderCropTooltip(Date.now());return;}
    const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y),tile=this.visualCropAddress(world.x,world.y),plot=this.farm.get(tile.x,tile.y);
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
    const animal=this.management.animals.find(item=>item.id===this.hoveredAnimal);
    if(!animal){this.hoveredAnimal=null;tooltip.hidden=true;return;}
    const name=animal.kind==='chicken'?'ไก่':animal.kind==='pig'?'หมู':'วัว';
    const remaining=animal.fedAt===null?0:Math.max(0,this.management.animalSettings[animal.kind].productionMinutes*60000-(now-animal.fedAt));
    tooltip.innerHTML=`<b>${name}</b><span>${animal.fedAt===null?'รออาหาร':remaining?'ผลิตใน '+this.formatDuration(remaining):'พร้อมเก็บผลผลิต'}</span>`;
  }

  private renderCropTooltip(now:number):void {
    if(!this.hoveredPlot)return;
    const tooltip=document.querySelector<HTMLElement>('#crop-tooltip'),plot=this.farm.get(this.hoveredPlot.col,this.hoveredPlot.row);if(!tooltip||!plot?.cropId||!plot.cropLevel||plot.plantedAt===null){if(tooltip)tooltip.hidden=true;this.hoveredPlot=null;return;}
    const pending=this.pendingCropVisuals.get(this.hoveredPlot.col+','+this.hoveredPlot.row);
    if(pending?.intent.plantedAt===plot.plantedAt){tooltip.innerHTML=`<b>🌱 ${cropName(plot.cropId)} · Lv.${plot.cropLevel}</b><span>${pending.action==='water'?'รดน้ำแล้ว · กำลังยืนยัน':'เก็บเกี่ยวแล้ว · รอยืนยันผลผลิต'}</span>`;return;}
    now=this.cropNow(plot,now);
    const seed=this.farm.seedVariant(plot.cropId,plot.cropLevel),stage=this.farm.stage(plot,now);let progress='ยังไม่รดน้ำ';
    if(plot.wateredAt!==null){const remaining=growthRemaining(plot.wateredAt,seed.growthMs/growthRate(plot),now);progress=remaining===0?'พร้อมเก็บเกี่ยว':`โตใน ${this.formatDuration(remaining)}`;}
    tooltip.innerHTML=`<b>🌱 ${cropName(plot.cropId)} · Lv.${plot.cropLevel}</b><span>${stage==='ready'?'พร้อมเก็บเกี่ยว':`กำลังเติบโต · ${progress}`}</span>`;
    const owner=plot.plantedBy??(this.coopGuest?this.coopOwner:null);
    if(owner&&owner!==(this.accountId??this.coopId)){
      const label=document.createElement('span');
      const name=this.cropOwnerNames.get(owner);
      label.textContent='ผู้ปลูก · '+(name||'กำลังโหลด…');
      tooltip.append(label);
      if(name===undefined&&supabase){
        this.cropOwnerNames.set(owner,'');
        void supabase.from('profiles').select('username').eq('id',owner).maybeSingle().then(({data,error})=>{
          if(error)this.cropOwnerNames.delete(owner);
          else this.cropOwnerNames.set(owner,data?.username??'ไม่พบชื่อผู้เล่น');
        });
      }
    }
  }

  private formatDuration(ms:number):string {const total=Math.ceil(ms/1000),minutes=Math.floor(total/60),seconds=total%60;return minutes?`${minutes}:${String(seconds).padStart(2,'0')}`:`${seconds} วิ`;}

  private playWateringFx(col:number,row:number):void {
    const p=plotPoint(col,row),depth=p.y+8,ring=this.add.graphics().lineStyle(2,0x9ee9ff,.95).strokeCircle(0,0,6).setPosition(p.x,p.y+3).setDepth(depth);
    this.tweens.add({targets:ring,scale:3.4,alpha:0,duration:520,ease:'Cubic.Out',onComplete:()=>ring.destroy()});
    const drop=this.add.text(p.x,p.y-3,'💧',{fontSize:'15px'}).setOrigin(.5).setDepth(depth+1);
    this.tweens.add({targets:drop,y:p.y-24,alpha:0,duration:680,ease:'Sine.Out',onComplete:()=>drop.destroy()});
    for(let i=0;i<5;i++){const angle=(Math.PI*2*i)/5,radius=7+((i%2)*3),splash=this.add.circle(p.x,p.y,2.5,0x8bdfff,.95).setDepth(depth+1);this.tweens.add({targets:splash,x:p.x+Math.cos(angle)*radius,y:p.y+Math.sin(angle)*radius-3,alpha:0,scale:.4,duration:380,ease:'Quad.Out',delay:i*18,onComplete:()=>splash.destroy()});}
  }

  private tutorialPlotGuide(tool:'hoe'|'seed'|'water'|'harvest') {
    if(!this.farmReady||this.observingId||this.staffVisit||this.isGameMenuOpen()||this.farm.activeTool!==tool)return null;
    const cam=this.cameras.main,canvas=this.game.canvas,screen=canvas.getBoundingClientRect();
    const sx=screen.width/this.scale.gameSize.width,sy=screen.height/this.scale.gameSize.height,now=Date.now();
    const options:Array<{left:number;top:number;width:number;height:number;right:number;bottom:number;distance:number}>=[];
    const add=(col:number,row:number)=>{
      const p=plotPoint(col,row),width=TILE_SIZE*cam.zoom*sx,height=TILE_SIZE*cam.zoom*sy;
      const x=screen.left+(cam.x+(p.x-cam.worldView.x)*cam.zoom)*sx,y=screen.top+(cam.y+(p.y-cam.worldView.y)*cam.zoom)*sy;
      if(x-width/2<0||y-height/2<0||x+width/2>document.documentElement.clientWidth||y+height/2>document.documentElement.clientHeight)return;
      options.push({left:x-width/2,top:y-height/2,width,height,right:x+width/2,bottom:y+height/2,distance:Math.hypot(p.x-this.position.x,p.y-this.position.y)});
    };
    if(tool==='hoe'){
      if(this.farm.hoeUses<1)return null;
      for(let row=9;row<=21;row++)for(let col=-8;col<=19;col++)if(this.isCropTile(col,row)&&!this.farm.get(col,row)?.tilled)add(col,row);
    }else for(const p of this.farm.plots.values()){
      const mine=!p.plantedBy||p.plantedBy===this.accountId;
      if(tool==='seed'&&p.tilled&&p.plantedAt===null&&(!p.tilledBy||p.tilledBy===this.accountId)||
        tool==='water'&&mine&&p.plantedAt!==null&&p.wateredAt===null||
        tool==='harvest'&&mine&&this.farm.stage(p,this.cropNow(p,now))==='ready')add(p.col,p.row);
    }
    options.sort((a,b)=>a.distance-b.distance);
    return options.find(p=>{const hit=document.elementFromPoint(p.left+p.width/2,p.top+p.height/2);return hit===canvas||!!hit?.closest('#game');})??null;
  }


  private isCropTile(col:number,row:number):boolean {
    return isGardenTile(col,row);
  }
  private drawPlot(col:number,row:number):void {
    const key=col+','+row;let plot=this.farm.get(col,row);this.plotViews.get(key)?.destroy();this.plotViews.delete(key);this.plotVisualFrames.delete(key);this.dryCropMarkers.delete(key);this.harvestReadyMarkers.delete(key);this.ownSoilHighlights.delete(key);
    const field=this.pendingFields.get(key);
    let fieldPreview=false;
    if(field?.action==='hoe'&&!plot?.tilled){
      plot={col,row,tilled:true,tilledBy:this.accountId,wateredAt:null,plantedAt:null,cropId:null,cropLevel:null};fieldPreview=true;
    }else if(field?.action==='seed'&&plot?.tilled&&plot.plantedAt===null){
      const seed=SEEDS.find(s=>s.id===field.seed);
      if(seed){plot={...plot,plantedAt:this.cropNow(plot),wateredAt:null,cropId:seed.cropId,cropLevel:seed.level,plantedBy:this.accountId};fieldPreview=true;}
    }
    if(!plot)return;
    const preview=this.pendingCropVisuals.get(key);
    const pending=preview?.intent.plantedAt===plot.plantedAt?preview:undefined;
    const frame=this.cropVisualFrame(plot,Date.now());
    const p=plotPoint(col,row),container=this.add.container(p.x,p.y).setDepth(p.y+1),soil=this.add.graphics();
    container.add(this.add.image(0,0,tilledArt(this,pending?.action==='water'||plot.wateredAt!==null)));
    container.add(soil);
    if(fieldPreview)container.setAlpha(.78);
    if(ownsTilledPlot(plot,this.accountId??(this.coopId||undefined),!this.coopGuest&&!this.observingId)){
      this.drawOwnSoilHighlight(soil,plot.plantedAt===null);
      this.ownSoilHighlights.set(key,soil);
    }
    if(frame!==null){const crop=this.cropSprite(plot.cropId??'turnip',frame);if(pending?.action==='harvest')crop.setAlpha(.55);container.add(crop);}
    if(!fieldPreview&&this.shouldMarkDry(plot,pending?.action==='water')){
      const marker=this.dryCropMarker();
      container.add(marker);this.dryCropMarkers.set(key,marker);
    }else if(!fieldPreview&&this.shouldMarkReady(plot,frame,pending?.action==='harvest')){
      const marker=this.harvestReadyMarker();
      container.add(marker);this.harvestReadyMarkers.set(key,marker);
    }
    this.plotViews.set(key,container);this.plotVisualFrames.set(key,frame);
  }
  private shouldMarkDry(plot:Plot,pendingWater:boolean):boolean{
    if(this.observingId||this.staffVisit)return false;
    return needsWaterMarker(plot,this.accountId??(this.coopId||undefined),!this.coopGuest,pendingWater);
  }
  private shouldMarkReady(plot:Plot,frame:CropArtFrame|null,pendingHarvest:boolean):boolean{
    if(this.observingId||this.staffVisit)return false;
    return needsHarvestMarker(plot,frame,this.accountId??(this.coopId||undefined),!this.coopGuest,pendingHarvest);
  }
  private harvestReadyMarker():Phaser.GameObjects.Image{
    const key='harvest-ready-marker';
    if(!this.textures.exists(key)){
      const g=this.add.graphics();
      harvestMarkerPixels((x,y,color)=>g.fillStyle(color,1).fillRect(x,y,1,1));
      g.generateTexture(key,HARVEST_MARKER_WIDTH,HARVEST_MARKER_HEIGHT);g.destroy();
    }
    // Off-center above foliage, rather than covering the fruit itself.
    return this.add.image(11,-22,key).setOrigin(.5,.5);
  }
  private dryCropMarker():Phaser.GameObjects.Image{
    const key='dry-crop-water-marker';
    if(!this.textures.exists(key)){
      const g=this.add.graphics();
      dryMarkerPixels((x,y,color)=>g.fillStyle(color,1).fillRect(x,y,1,1));
      g.generateTexture(key,DRY_MARKER_WIDTH,DRY_MARKER_HEIGHT);g.destroy();
    }
    // Decorative only: no interactive hitbox, input handler, physics or save.
    return this.add.image(0,-15,key).setOrigin(.5,.5);
  }
  private drawOwnSoilHighlight(soil:Phaser.GameObjects.Graphics,empty:boolean):void {
    const alpha=empty?1:0.87;
    // A dark under-stroke and bold warm-gold keyline remain readable on
    // both freshly tilled and moist plots, without outlining any other owner.
    soil.lineStyle(4,0x382718,0.85).strokeRoundedRect(-13.5,-13.5,27,27,4);
    soil.lineStyle(2,0xffd66e,alpha).strokeRoundedRect(-14,-14,28,28,4);
    for(const x of [-1,1])for(const y of [-1,1]){
      soil.fillStyle(0xffecad,alpha).fillRect(x<0?-14:9,y<0?-14:12,5,2);
      soil.fillRect(x<0?-14:12,y<0?-14:9,2,5);
    }
  }

  private cropVisualFrame(plot:Plot,now:number):CropArtFrame|null {
    now=this.cropNow(plot,now);
    const stage=this.farm.stage(plot,now);
    if(stage===null)return null;
    if(plot.wateredAt===null||!plot.cropId||!plot.cropLevel)return cropArtFrame(stage,false,0);
    const duration=this.farm.seedVariant(plot.cropId,plot.cropLevel).growthMs/growthRate(plot);
    const elapsed=growthClock(now)-growthClock(plot.wateredAt);
    return cropArtFrame(stage,true,elapsed/Math.max(1,duration));
  }
  private cropSprite(crop:CropId,frame:CropArtFrame):Phaser.GameObjects.Image {
    const key='crop-art:'+crop+':'+frame;
    // Each visual frame is baked once per game texture manager, rather than
    // replaying pixel draw calls per plant or sending any new game requests.
    if(!this.textures.exists(key)){
      const g=this.add.graphics();
      for(const run of cropArtwork(crop,frame))g.fillStyle(run.color,run.alpha).fillRect(run.x,run.y,run.w,1);
      g.generateTexture(key,CROP_ART_WIDTH,CROP_ART_HEIGHT);
      g.destroy();
    }
    return this.add.image(0,0,key).setOrigin(.5,CROP_ART_ORIGIN_Y);
  }
  private drawGround():void{
    const key=landscape(this,road,isVisualGardenTile);
    this.add.image(0,MAP_VISUAL_TOP,paintNorthernMeadow(this)).setOrigin(0).setDepth(-1);
    this.add.image(0,0,key).setOrigin(0).setDepth(-1);
  }

  private drawDecor():void{
    this.blockers.push(...lake(this));
    for(let x=18;x<MAP_WIDTH;x+=76)oak(this,x,MAP_VISUAL_TOP+28+Math.round(9*Math.sin(x)),false);
    for(let x=0;x<MAP_WIDTH;x+=53){oak(this,x,38+Math.round(14*Math.sin(x)),false);oak(this,x+22,MAP_HEIGHT+32,false);}
    // Group trees around the meadows and leave the farm lanes unobstructed.
    for(const [cx,cy,r] of [[5,5,3],[14,5,3],[38,5,3],[70,7,5],[3,18,1],[3,33,1],[8,40,3],[51,19,3],[69,35,5],[76,23,2]]){
      for(let i=0;i<r*3;i++){
        const a=i*2.4,d=Math.sqrt(i/(r*3))*r;
        const x=Math.round((cx+Math.cos(a)*d)*32),y=Math.round((cy+Math.sin(a)*d)*32);
        if(road(x>>5,y>>5)||road(x>>5,(y>>5)-1))continue;
        if(x>=6*TILE_SIZE&&x<30*TILE_SIZE&&y>=10*TILE_SIZE&&y<42*TILE_SIZE)continue;
        this.trees?.push({x,y});oak(this,x,y,i%4===0);this.bush(x+28,y+12);
        this.blockers.push({x:x-12,y:y-6,width:24,height:26});
      }
    }
    this.drawGardenFence();this.drawAnimalPen();
  }
  private bush(x:number,y:number):void{shrubArt(this,x,y);}
  private drawHouse():void{
    this.houseView?.destroy();
    if(this.houseBlocker){const i=this.blockers.indexOf(this.houseBlocker);if(i>=0)this.blockers.splice(i,1);}
    const level=(this.coopGuest||this.staffVisit)?this.guestHouseLevel:this.houseLevel;
    const span=cottageSpan(level),x=816-span/2,y=128;
    this.houseView=this.add.container(x,y).setDepth(y+128);
    // Bake once per level. The texture has transparent padding for the taller
    // roof; placement, render depth, interaction rectangle and collider are fixed.
    const key='farm-cottage-art-v2-'+level,padX=8,padTop=level<=5?120:320;
    if(!this.textures.exists(key)){
      const art=this.make.graphics({x:0,y:0},false);
      cottage(art,span,level,padX,padTop);
      art.generateTexture(key,span+padX*2,padTop+140);
      art.destroy();
    }
    this.houseView.add([this.add.image(-padX,-padTop,key).setOrigin(0),this.add.rectangle(0,-4,span,132,0,0).setOrigin(0)]);
    this.houseBlocker={x,y:y+12,width:span,height:116};
    this.blockers.push(this.houseBlocker);
    this.drawHouseSign();
  }
  private rememberStaffFarmNames(row:StaffWalkResult):void{
    this.staffFarmNames.set(row.id,row.name);
    for(const peer of row.peers??[])this.staffFarmNames.set(peer.id,peer.name);
  }
  private farmSignOwner():string{
    const own=this.ownFarmUsername||this.rankUsername||this.coopName;
    // A staff target may itself be visiting another farm. Only use the
    // actual map owner's id, not the followed player's name.
    if(this.staffVisit){
      const map=this.staffVisit.map;
      if(map===this.accountId)return own;
      return this.staffFarmNames.get(map)||this.socialNames.get(map)||'';
    }
    // Remote spectator response does not identify the map owner; do not
    // mislabel it with the visitor or observed player's personal username.
    if(this.observingId&&!this.observingCoopPeer)return '';
    if(this.coopGuest)return this.coopGuestName||(this.coopOwner?this.socialNames.get(this.coopOwner):'')||'';
    return own;
  }
  private refreshHouseSign():void{
    const label=this.houseSignText;if(!label)return;
    const name=this.farmSignOwner().trim()||'ฟาร์ม';
    if(this.houseSignRawName===name)return;
    this.houseSignRawName=name;
    const graphemes=name.match(/\P{M}\p{M}*|\p{M}+/gu)??Array.from(name);
    const chars=graphemes.slice(0,40);
    label.setText(chars.join('')+(chars.length<graphemes.length?'…':''));
    while(label.width>84&&chars.length>1){chars.pop();label.setText(chars.join('')+'…');}
  }
  private drawHouseSign():void{
    // At the front-right lawn strip, below the house's y=256 collider and
    // above the main y=288 path. Decorative only; no new blocker or purchase.
    this.houseSign?.destroy();
    const sign=this.add.container(886,282).setDepth(282);
    const g=this.add.graphics();
    g.fillStyle(0x2d4932,.32).fillEllipse(0,1,100,8);
    for(const x of [-35,35]){
      g.fillStyle(0x4b342b).fillRect(x-3,-24,7,26);
      g.fillStyle(0x91603d).fillRect(x-1,-23,4,24);
      g.fillStyle(0xc18b52).fillRect(x-1,-20,1,19);
    }
    g.fillStyle(0x493027).fillRect(-49,-25,98,18);
    g.fillStyle(0x8b5635).fillRect(-47,-23,94,14);
    g.fillStyle(0xba854d).fillRect(-46,-22,92,4);
    g.fillStyle(0xa76e41).fillRect(-46,-17,92,7);
    g.fillStyle(0x70452e).fillRect(-46,-11,92,2);
    g.fillStyle(0xd29d61).fillRect(-44,-20,20,1).fillRect(22,-14,22,1);
    g.fillStyle(0xe2bf7a).fillRect(-45,-18,2,2).fillRect(43,-18,2,2);
    const label=this.add.text(0,-16,'ฟาร์ม',{fontFamily:'Arial, sans-serif',fontSize:'12px',fontStyle:'bold',color:'#fff0c7',stroke:'#543426',strokeThickness:1}).setOrigin(.5).setResolution(2);
    sign.add([g,label]);this.houseSign=sign;this.houseSignText=label;this.houseSignRawName='';this.refreshHouseSign();
  }
  private paintPenMarks(g:Phaser.GameObjects.Graphics,marks:readonly CottageMark[],dx=0,dy=0):void{
    for(const mark of marks){
      g.fillStyle(mark.color,mark.alpha);
      if(mark.kind==='rect')g.fillRect(mark.x+dx,mark.y+dy,mark.w,mark.h);
      else g.fillEllipse(mark.x+dx,mark.y+dy,mark.w,mark.h);
    }
  }
  private cachedPenTexture(key:string,marks:readonly CottageMark[],width:number,height:number,dx=0,dy=0):string{
    if(!this.textures.exists(key)){
      const art=this.make.graphics({x:0,y:0},false);
      this.paintPenMarks(art,marks,dx,dy);
      art.generateTexture(key,width,height);
      art.destroy();
    }
    return key;
  }
  private drawPenBarn(kind:AnimalKind,col:number,row:number):void{
    const key=this.cachedPenTexture('farm-pen-barn-v2-'+kind,penBarnArtwork(kind),
      PEN_BARN_W+PEN_BARN_PAD_X*2,PEN_BARN_H+PEN_BARN_PAD_TOP+8,PEN_BARN_PAD_X,PEN_BARN_PAD_TOP);
    this.add.image(col*TILE_SIZE-PEN_BARN_PAD_X,row*TILE_SIZE-PEN_BARN_PAD_TOP,key).setOrigin(0).setDepth((row+3)*TILE_SIZE);
  }
  private drawFence(x1:number,y1:number,x2:number,y2:number):void{
    const dx=Math.sign(x2-x1),dy=Math.sign(y2-y1),steps=Math.max(Math.abs(x2-x1),Math.abs(y2-y1));
    const horizontal=dx!==0;
    const key=this.cachedPenTexture('farm-timber-fence-v2-'+(horizontal?'h':'v'),penFenceArtwork(horizontal),TILE_SIZE,TILE_SIZE);
    for(let i=0;i<=steps;i++){
      const x=(x1+i*dx)*TILE_SIZE,y=(y1+i*dy)*TILE_SIZE;
      this.add.image(x,y,key).setOrigin(0).setDepth(y+16);
    }
  }
  private drawGardenFence():void{
    const segments=GARDEN_FENCE_SEGMENTS;
    for(const [x1,y1,x2,y2] of segments){
      this.drawFence(x1,y1,x2,y2);
      this.blockers.push({x:x1*TILE_SIZE,y:y1*TILE_SIZE,
        width:(x2-x1+1)*TILE_SIZE,height:(y2-y1+1)*TILE_SIZE});
    }
  }
  private drawAnimalPen():void{
    for(const kind of ['chicken','pig','cow'] as const){const zone=ANIMAL_PENS[kind],left=zone.left,right=left+16,top=zone.top,bottom=zone.bottom,gate=top+5;
      this.drawPenBarn(kind,left+2,top+1);
      this.drawFence(left,top,right,top);this.drawFence(left,bottom,right,bottom);this.drawFence(left,top,left,gate-1);this.drawFence(left,gate+2,left,bottom);this.drawFence(right,top,right,bottom);
      const gateBlocker:Rect={x:left*TILE_SIZE,y:gate*TILE_SIZE,width:7,height:2*TILE_SIZE};this.animalGateBlockers[kind]=gateBlocker;
      this.blockers.push({x:(left+2)*TILE_SIZE,y:(top+1)*TILE_SIZE+12,width:4*TILE_SIZE,height:2*TILE_SIZE+20},{x:left*TILE_SIZE,y:top*TILE_SIZE,width:(right-left)*TILE_SIZE,height:7},{x:left*TILE_SIZE,y:bottom*TILE_SIZE,width:(right-left)*TILE_SIZE,height:7},{x:left*TILE_SIZE,y:top*TILE_SIZE,width:7,height:(gate-top)*TILE_SIZE},gateBlocker,{x:left*TILE_SIZE,y:(gate+2)*TILE_SIZE,width:7,height:(bottom-gate-2)*TILE_SIZE},{x:right*TILE_SIZE,y:top*TILE_SIZE,width:7,height:(bottom-top)*TILE_SIZE});
      const troughKey=this.cachedPenTexture('farm-pen-trough-v2-'+kind,penTroughArtwork(kind),38,20);
      this.add.image((left+12)*TILE_SIZE,(bottom-3)*TILE_SIZE,troughKey).setOrigin(0).setDepth((bottom-2)*TILE_SIZE+18);
      const gateView=this.add.graphics().setDepth(gate*TILE_SIZE+20);
      this.paintPenMarks(gateView,penGateArtwork(),left*TILE_SIZE,gate*TILE_SIZE);
      this.animalGateViews[kind]=gateView;
      const lockAt=tileToWorld(left+8,top+4),lock=this.add.container(lockAt.x,lockAt.y).setDepth(lockAt.y+30),icon=this.add.graphics();icon.fillStyle(0x1d3028,.82).fillRoundedRect(-23,-21,46,42,9).lineStyle(2,0xffe19a).strokeRoundedRect(-23,-21,46,42,9);icon.lineStyle(4,0xffe19a).strokeRoundedRect(-8,-12,16,19,7);icon.fillStyle(0xffe19a).fillRoundedRect(-12,-3,24,18,4).fillStyle(0x503b2d).fillCircle(0,4,3);lock.add(icon);lock.add(this.add.text(0,28,zone.label,{fontFamily:'monospace',fontSize:'11px',color:'#fff1cf',stroke:'#243729',strokeThickness:3}).setOrigin(.5));this.animalLocks[kind]=lock;
    }
  }
  private syncAnimalViews():void{
    const animals=this.management.animals;
    const current=new Set(animals.map(animal=>animal.id));
    for(const [id,view] of this.animalViews)if(!current.has(id)){this.tweens.killTweensOf(view);view.destroy();this.animalViews.delete(id);}
    for(const [index,animal] of animals.entries()){
      if(this.animalViews.has(animal.id))continue;
      const zone=ANIMAL_PENS[animal.kind],localIndex=animals.filter(item=>item.kind===animal.kind).findIndex(item=>item.id===animal.id),baseX=(zone.left+5+(localIndex%4)*2)*TILE_SIZE+16,baseY=(zone.top+5+Math.floor(localIndex/4)*2)*TILE_SIZE+18;
      const view=this.add.container(baseX,baseY).setDepth(baseY+12);
      const art=this.add.image(0,0,this.animalTexture(animal.kind,0)).setOrigin(.5,ANIMAL_ART_ORIGIN_Y);
      if(animal.kind==='chicken')art.setScale(.85);
      view.add(art);this.animalViews.set(animal.id,view);
      this.tweens.add({targets:view,x:baseX+6,onYoyo:()=>view.setData("facing",-1),onRepeat:()=>view.setData("facing",1),duration:2500+index*190,yoyo:true,repeat:-1,ease:'Sine.inOut'});
      this.tweens.add({targets:view,y:baseY+3,duration:1300+index*120,yoyo:true,repeat:-1,ease:'Sine.inOut',onUpdate:()=>view.setDepth(view.y+12)});
    }
  }
  private animalTexture(kind:AnimalKind,pose:AnimalPose):string{
    const key=animalArtKey(kind,pose);
    if(!this.textures.exists(key)){
      const g=this.make.graphics({x:0,y:0},false);
      for(const run of animalArtwork(kind,pose))g.fillStyle(run.color,run.alpha).fillRect(run.x,run.y,run.w,1);
      g.generateTexture(key,ANIMAL_ART_WIDTH,ANIMAL_ART_HEIGHT);g.destroy();
    }
    return key;
  }
  private createPlayer():void{
    this.position=tileToWorld(25,9);
    this.player=this.add.sprite(this.position.x,this.position.y,'farmer',0).setOrigin(.5,1).setScale(1.5).setDepth(this.position.y);
  }
  private updateFarmAudio():void {
    this.farmAudio.setActive(this.farmReady&&!document.hidden&&document.body.classList.contains('game-ready'));
  }

  private updateCoopBonus():void{
    const room=this.coopOwner,badge=document.querySelector<HTMLElement>('#coop-growth-bonus')!;
    if(!room||!supabase){badge.hidden=true;return;}
    if(document.hidden)return;
    const generation=this.coopBonusChecks.begin(Date.now());if(generation===undefined)return;
    const client=supabase;
    void (async()=>{
      let failed=false;
      try{
        const {data,error}=await client.rpc('coop_growth_percent',{target:room}).abortSignal(AbortSignal.timeout(5000));
        if(!this.coopBonusChecks.isCurrent(generation)||this.coopOwner!==room)return;
        failed=!!error;
        badge.hidden=failed || (data!==20 && data!==25 && data!==30);
        if(!badge.hidden)badge.textContent=`🌱 Co-op · พืชโตเร็วขึ้น ${data}%`;
      }catch{
        failed=true;
        if(this.coopBonusChecks.isCurrent(generation)&&this.coopOwner===room)badge.hidden=true;
      }finally{this.coopBonusChecks.finish(generation,Date.now(),failed);}
    })();
  }

  update(_time: number, delta: number): void {
    // A single slow pulse shared by all owned borders. Only alpha changes;
    // no new graphics, per-plot tweens, allocations or network activity.
    if(!this.reducedSoilMotion&&_time>=this.soilGlowAt&&this.ownSoilHighlights.size){
      this.soilGlowAt=_time+50;
      const alpha=0.78+0.22*(0.5-0.5*Math.cos(_time*Math.PI*2/2200));
      for(const outline of this.ownSoilHighlights.values())outline.setAlpha(alpha);
    }
    this.updateFarmAudio();
    this.updateStaff(_time);
    if(this.isCasting()){
      this.fishingLine??=this.add.graphics();
      this.drawFishingLine(this.fishingLine,this.player.x,this.player.y,_time);
    }else this.fishingLine?.setVisible(false);
    const visibleFashion=this.observingId?EMPTY_FASHION:this.equippedFashion;
    this.renderFashionSet(_time,this.player,'self',visibleFashion,this.selfFashionLayers,true);
    const winterNow=Date.now();
    this.nature(winterNow);this.winterEffect(winterNow);this.holiday.updateSleigh(winterNow);
    void this.trySantaDraw(winterNow);
    this.lighting(Date.now());
    this.updateCoopBonus();
    const animals=this.management.animals;
    const now=Date.now();
    for(const animal of animals){
      const view=this.animalViews.get(animal.id);
      if(!view)continue;
      view.setVisible(!this.staffVisit);
      if(this.staffVisit)continue;
      const art=view.getAt<Phaser.GameObjects.Image>(0);
      const hungry=animal.fedAt===null;
      const ready=animal.fedAt!==null&&now-animal.fedAt>=this.management.animalSettings[animal.kind].productionMinutes*60000;
      const phase=_time+animal.id*97;
      const base=animal.kind==='chicken'?.85:1;
      const walking=!hungry&&!ready;
      for(const tween of this.tweens.getTweensOf(view)){

        tween.timeScale=1.65;
        if(walking&&tween.paused)tween.resume();
        else if(!walking&&!tween.paused)tween.pause();
      }
      const stride=walking?Math.floor(phase/180)%4:0,pose:AnimalPose=stride===1?1:stride===3?2:0;
      const texture=animalArtKey(animal.kind,pose);
      if(art.texture.key!==texture)art.setTexture(this.animalTexture(animal.kind,pose));
      art.setScale(base*(hungry?.78:ready?1.2:1)*(view.getData('facing')??1),base*(ready?1.13:1));
      art.setPosition(hungry?Math.sin(phase/35)*2:0,ready?-12*Math.max(0,Math.sin(phase/135))**2:0);
    }
    for(const [id,target] of this.peerTargets){
      const sprite=this.peers.get(id);if(!sprite)continue;
      const dx=target.x-sprite.x,dy=target.y-sprite.y,blend=1-Math.exp(-Math.min(delta,40)/90);
      sprite.x+=dx*blend;sprite.y+=dy*blend;sprite.setDepth(sprite.y);
      this.peerLabels.get(id)?.setVisible(this.showNames).setPosition(sprite.x,sprite.y-sprite.displayHeight-4).setDepth(sprite.y+2);
      this.chat.position(id,sprite);
      if(target.fishing){
        const line=this.peerFishingLines.get(id)??this.add.graphics();
        this.peerFishingLines.set(id,line);
        this.drawFishingLine(line,sprite.x,sprite.y,_time);
      }else this.removeFishingLine(id);
      const moving=Math.abs(dx)+Math.abs(dy)>1;
      const direction=Math.abs(dx)>Math.abs(dy)?(dx<0?2:1):(dy<0?3:0);
      let rendered=this.peerFashionLayers.get(id);
      if(!rendered){rendered={};this.peerFashionLayers.set(id,rendered);}
      this.renderFashionSet(_time,sprite,id,target.fashion,rendered);
      sprite.setFrame(outfitFrame(sprite.texture.key,direction,moving?1+Math.floor(_time/160)%2:0,(this.outfitActions.get(sprite)??0)>_time));
    }
    for(const [id,peer] of this.walkPeers){
      const dx=peer.x-peer.sprite.x,dy=peer.y-peer.sprite.y,blend=1-Math.exp(-Math.min(delta,40)/160);
      peer.sprite.x+=dx*blend;peer.sprite.y+=dy*blend;peer.sprite.setDepth(peer.sprite.y);
      const moving=Math.abs(dx)+Math.abs(dy)>1,direction=Math.abs(dx)>Math.abs(dy)?(dx<0?2:1):(dy<0?3:0);
      peer.sprite.setFrame(outfitFrame(peer.sprite.texture.key,direction,moving?1+Math.floor(_time/160)%2:0,(this.outfitActions.get(peer.sprite)??0)>_time));
      this.renderFashionSet(_time,peer.sprite,'walk:'+id,peer.fashion,peer.layers);
      peer.label.setVisible(this.showNames).setPosition(peer.sprite.x,peer.sprite.y-peer.sprite.displayHeight-4).setDepth(peer.sprite.y+2);
    }
    const blocked=this.isGameMenuOpen()||!!this.observingId||this.chat.isTyping();
    if(blocked!==this.menuBlocked){
      this.menuBlocked=blocked;this.input.keyboard?.resetKeys();this.touchPointers.clear();this.touchAxes={x:0,y:0};this.canvasGestures?.cancel();
      if(this.input?.keyboard?.manager){this.input.keyboard.enabled=true;this.input.keyboard.manager.preventDefault=false;}
    }
    if(this.coopChannel&&!(this.staff&&this.staffHidden)){
      const payload=this.coopPositionPublisher.take(_time,()=>this.observingCoopPeer
        ?{id:this.coopId,hidden:true}
        :(()=>{const fashion=this.observingId?EMPTY_FASHION:this.ownedFashion(),legacy=legacyFashion(fashion);
          return {id:this.coopId,name:this.coopName,wing:legacy.equippedWing,hat:legacy.santaHatEquipped,fashion,fishing:this.isCasting(),outfit:this.player.texture.key==='farmer'?'gardener-man':this.player.texture.key,x:this.position.x,y:this.position.y};})());
      if(payload)void this.coopChannel.send({type:'broadcast',event:'position',payload});
    }
    for(const kind of ['chicken','pig','cow'] as const)if(this.management.animalZonesUnlocked[kind]){if(this.animalLocks[kind]){this.animalLocks[kind]!.destroy();delete this.animalLocks[kind];}this.animalGateViews[kind]?.destroy();delete this.animalGateViews[kind];const gate=this.animalGateBlockers[kind];if(gate){const index=this.blockers.indexOf(gate);if(index>=0)this.blockers.splice(index,1);delete this.animalGateBlockers[kind];}}
    if(_time>=this.nextHudRefresh){this.nextHudRefresh=_time+500;this.updateCountdown(Date.now());this.updateHoveredCrop(undefined);this.syncAnimalViews();this.updateFishingHud();}
    if(this.dryCropMarkers.size){
      const pulse=(1+Math.sin(_time/380))*.5,y=-15-Math.round(pulse*2),alpha=.86+pulse*.14;
      for(const marker of this.dryCropMarkers.values()){marker.y=y;marker.alpha=alpha;}
    }
    if(this.harvestReadyMarkers.size){
      const pulse=(1+Math.sin(_time/520))*.5,alpha=.78+pulse*.22;
      for(const marker of this.harvestReadyMarkers.values())marker.alpha=alpha;
    }
    if(_time>=this.nextCropRefresh){
      this.nextCropRefresh=_time+250;
      const now=Date.now();
      for(const plot of this.farm.plots.values()){
        if(this.pendingFields.has(plot.col+','+plot.row))continue;
        const key=`${plot.col},${plot.row}`,frame=this.cropVisualFrame(plot,now);
        const preview=this.pendingCropVisuals.get(key);
        const pending=preview?.intent.plantedAt===plot.plantedAt?preview:undefined;
        if(this.plotVisualFrames.get(key)!==frame||this.dryCropMarkers.has(key)!==this.shouldMarkDry(plot,pending?.action==='water')
          ||this.harvestReadyMarkers.has(key)!==this.shouldMarkReady(plot,frame,pending?.action==='harvest'))
          this.drawPlot(plot.col,plot.row);
      }
    }
    const input=blocked||this.canvasGestures?.suppressMovement?{x:0,y:0}:{x:Phaser.Math.Clamp(Number(this.keys.right.isDown||this.keys.right2.isDown)-Number(this.keys.left.isDown||this.keys.left2.isDown)+this.touchAxes.x+this.gestureAxes.x,-1,1),y:Phaser.Math.Clamp(Number(this.keys.down.isDown||this.keys.down2.isDown)-Number(this.keys.up.isDown||this.keys.up2.isDown)+this.touchAxes.y+this.gestureAxes.y,-1,1)};
    if(input.x||input.y)this.resumeMobileFollow();
    const previousTile=worldToTile(this.position.x,this.position.y);
    const beforeMove={...this.position};this.position=move(this.position,input,105,Math.min(delta,40)/1000,this.blockers);
    this.position.x=Phaser.Math.Clamp(this.position.x,2*TILE_SIZE+12,MAP_WIDTH-2*TILE_SIZE-12);
    this.position.y=Phaser.Math.Clamp(this.position.y,2*TILE_SIZE+12,MAP_HEIGHT-2*TILE_SIZE-12);
    if(!this.farmReady){this.movementBeforeFarmReady.x+=this.position.x-beforeMove.x;this.movementBeforeFarmReady.y+=this.position.y-beforeMove.y;}
    this.player.setPosition(this.position.x,this.position.y);
    if(input.x||input.y)this.direction=input.x<0?'west':input.x>0?'east':input.y<0?'north':'south';
    const facingRow:Record<string,number>={south:0,west:2,east:1,north:3};
    const frame=input.x||input.y?1+Math.floor(_time/160)%2:0;
    this.player.setFrame(outfitFrame(this.player.texture.key,facingRow[this.direction],frame,(this.outfitActions.get(this.player)??0)>_time));
    this.player.setDepth(this.position.y);
    this.chat.position(CHAT_SELF,this.player);
    // The kitten only observes existing local/Co-op avatar positions.
    // A non-owner never receives owner behaviour. No network or persistence.
    let kittenFocus:KittenFocus|null=null;
    const kitten=this.thangThang;
    if(kitten&&this.farmReady&&!this.observingId){
      if(kitten.identity.verified(this.accountId,this.ownFarmUsername))kittenFocus={id:this.accountId!,x:this.position.x,y:this.position.y};
      else for(const [id,peer] of this.peers){
        const name=this.peerLabels.get(id)?.text??'';
        if(kitten.identity.verified(id,name)){kittenFocus={id,x:peer.x,y:peer.y};break;}
      }
    }
    kitten?.update(_time,delta,this.blockers,kittenFocus,this.coopOwner??this.accountId??'local',this.farmReady&&!this.staffVisit&&!this.observingId,!blocked);
    if(input.x||input.y){const currentTile=worldToTile(this.position.x,this.position.y);if(currentTile.x!==previousTile.x||currentTile.y!==previousTile.y)this.scheduleAutoSave(5000);}
  }
}
