import type { FashionEffectId,EquippedFashion } from '../simulation/fashionEffects';
import { supabase } from './supabase';
import { isNewPremiumOutfit } from '../simulation/outfits';
import type { HarvestIntent } from '../simulation/harvestInput';
import type { PlotQuota } from '../simulation/farming';
import { startOnlinePresence,stopOnlinePresence } from './onlinePresence';

import { DEFAULT_ANIMAL_SETTINGS, type Animal, type AnimalKind, type AnimalSettings, type Order } from '../simulation/management';
import { CROPS, DEFAULT_CROP_CATALOG, HOES, type CropId, type CropLevelCatalog, type CropRuntimeCatalog, type HoeId, type Tool } from '../simulation/farming';
export interface CropSettingRow { crop_id: CropId; seed_price: number; sell_price: number; growth_minutes: number; yield_multiplier: number }
export interface CropLevelSettingRow { crop_id: CropId; level: number; seed_price: number; sell_price: number; growth_minutes: number; yield_multiplier: number }
export interface HoeSettingRow { hoe_id: HoeId; price: number }
export interface AnimalSettingRow { animal_id:AnimalKind; price:number; production_minutes:number; sell_price:number; feed_crop_cost:number }
export interface FarmSnapshot {
  fashionCatalogVersion?:number;
  equippedFashion?:EquippedFashion;
  wingEquipped?: boolean;
  santaHatEquipped?: boolean;
  fishingReadyAt?:number|null;
  discountUntil?:number|null;
  equippedWing?: FashionEffectId|null;
  resetToken?:string; plotLayoutVersion?:number; plotRevision?:number; adminRevision?:number; harvestRevision?:number; bulkPurchaseRevision?:number; seedGiftRevision?:number; adminItem?:string; saveSource?:string; version: 1; houseLevel?:number; gold: number; level: number; exp: number; seeds: number; turnips: number; seedInventory?: Record<string,number>; harvestInventory?: Record<string,number>; selectedSeedId?: string; selectedFeedKind?:AnimalKind; activeTool?: Tool; hoeId?: 'stone'|'iron'|'diamond'; hoeUses?: number; hoeInventory?: Array<'stone'|'iron'|'diamond'>; hoeCharges?: Partial<Record<'stone'|'iron'|'diamond',number>>; animalZoneUnlocked?: boolean; animalZonesUnlocked?:Partial<Record<AnimalKind,boolean>>; animalPenPurchasedAt?:Partial<Record<AnimalKind,string>>; player: { x:number; y:number }; animals: Animal[]; queue: Order[]; plots: Array<{ col: number; row: number; tilled: boolean; wateredAt: number | null; plantedAt: number | null; cropId: string | null; cropLevel?: number|null; plantedBy?:string; tilledBy?:string; growthRate?:number }> }
export interface AdminPlayer {id:string;username:string;staff?:boolean;created_at:string;banned_until:string|null;snapshot:Partial<FarmSnapshot>}
export interface AdminOverview {total:number;gold:number;levelled:number;days:Array<{day:string;count:number}>;players:AdminPlayer[]}
function usernameEmail(username: string): string {
  const normalized=username.trim().toLowerCase();
  if(!/^[a-z0-9_]{3,20}$/.test(normalized))throw new Error('Username ต้องมี 3–20 ตัว ใช้ a-z, 0-9 หรือ _ เท่านั้น');
  return `${normalized}@accounts.softfarm.invalid`;
}
export class FarmRepository {
  async adminOverview(search='',offset=0):Promise<AdminOverview>{
    const {data,error}=await supabase!.rpc('admin_farm_dashboard',{search,start_at:offset});if(error)throw error;return data as AdminOverview;
  }
  async adminRestart(target:string,deleteAccount:boolean,confirmedName:string):Promise<void>{
    const {error}=await supabase!.rpc('admin_confirm_restart_farm',{target,delete_account:deleteAccount,confirmed_name:confirmedName});
    if(error)throw error;
  }
  async adminAccount(target:string,suspended:boolean):Promise<void>{
    const {error}=await supabase!.rpc('admin_farm_account',{target,suspended});if(error)throw error;
  }
  async adminItem(target:string,item:string,quantity:number):Promise<void>{
    const {error}=await supabase!.rpc('admin_farm_item',{target,item,quantity});if(error)throw error;
  }
  async adjustItem(target:string,item:string,delta:number):Promise<void>{
    const {error}=await supabase!.rpc('farm_adjust_item',{target,item,delta});if(error)throw error;
  }
  async drawFashion(requestId:string,revision:number,price:number,resetToken?:string):Promise<{state:FarmSnapshot;item:string;rarity:string;cost:number;replayed:boolean}>{
    const {data,error}=await supabase!.rpc('farm_draw_fashion',{p_request_id:requestId,p_revision:revision,p_unit_price:price,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(8000));
    if(error)throw error;
    if(!data?.state)throw Error('Fashion draw response missing');
    return data;
  }
  async grantStaffSelf(item:string,quantity:number,requestId:string,revision:number,resetToken?:string):Promise<{state:FarmSnapshot;requestId:string;item:string;quantity:number}>{
    const {data,error}=await supabase!.rpc('farm_staff_grant_self',{p_item:item,p_quantity:quantity,p_request_id:requestId,p_revision:revision,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(8000));
    if(error)throw error;
    if(!data?.state)throw Error('Grant response missing');
    return data;
  }
  async setStaff(target:string,enabled:boolean):Promise<void>{
    const {error}=await supabase!.rpc('farm_set_staff',{target,enabled});if(error)throw error;
  }
  async upgradePrices():Promise<Record<string,number>>{
    const {data,error}=await supabase!.from('farm_upgrade_settings').select('key,price');if(error)throw error;
    return Object.fromEntries((data??[]).map(row=>[row.key,Number(row.price)]));
  }
  async updateUpgradePrice(key:string,price:number):Promise<void>{
    if(!Number.isSafeInteger(price)||price<0)throw new Error('ราคาต้องเป็นจำนวนเต็มตั้งแต่ 0');
    if(key==='fashion-gacha'||/^house-(6|7|8|9|10)$/.test(key)||key.startsWith('character-')&&isNewPremiumOutfit(key.slice(10))){
      const {data,error}=await supabase!.from('farm_upgrade_settings').upsert({key,price}).select('key,price').single();
      if(error)throw error;if(data?.key!==key||data?.price!==price)throw new Error('ไม่สามารถยืนยันการตั้งราคาตัวละคร');return;
    }
    const {error}=await supabase!.from('farm_upgrade_settings').update({price}).eq('key',key);if(error)throw error;
  }
  async purchaseHouse(level:number,price:number,revision:number,resetToken?:string):Promise<FarmSnapshot>{
    const {data,error}=await supabase!.rpc('farm_purchase_house',{p_level:level,p_unit_price:price,p_revision:revision,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(12000));if(error)throw error;return data as FarmSnapshot;
  }
  async purchaseAnimalPen(kind:AnimalKind,revision:number,resetToken?:string):Promise<FarmSnapshot>{
    if(!supabase)throw new Error('Supabase unavailable');
    const {data,error}=await supabase.rpc('farm_purchase_animal_pen',{p_kind:kind,p_revision:revision,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(12000));
    if(error)throw error;
    if(!data||typeof data!=='object')throw new Error('ยังไม่ได้รับผลยืนยันจากเซิร์ฟเวอร์');
    return data as FarmSnapshot;
  }
  async buyBulk(item:string,quantity:number,unitPrice:number,requestId:string,revision:number,resetToken?:string):Promise<FarmSnapshot>{
    if(!supabase)throw new Error('Supabase unavailable');
    const payload={p_item:item,p_quantity:quantity,p_unit_price:unitPrice,p_request_id:requestId,p_revision:revision,p_reset_token:resetToken??null};
    const {data,error}=await supabase.rpc('farm_buy_bulk',payload).abortSignal(AbortSignal.timeout(12000));
    if(error)throw error;
    if(!data||typeof data!=='object'||typeof data.adminRevision!=='number')throw new Error('Unconfirmed purchase response');
    return data as FarmSnapshot;
  }
  async purchaseThief(crop:CropId):Promise<FarmSnapshot>{
    const {data,error}=await supabase!.rpc('farm_purchase_crop_thief',{crop});if(error)throw error;return data as FarmSnapshot;
  }
  async act(target:string,action:Tool,col:number,row:number,seed:string,hoe:string):Promise<{actor:FarmSnapshot;plots:FarmSnapshot['plots'];plotRevision?:number;quota?:PlotQuota|null}> {
    if(!supabase)throw new Error('Supabase unavailable');
    const {data,error}=await supabase.rpc('coop_act',{target,action,tile_col:col,tile_row:row,seed,hoe});
    if(error)throw error;return data as {actor:FarmSnapshot;plots:FarmSnapshot['plots'];plotRevision?:number;quota?:PlotQuota|null};
  }
  async plotQuota(map?:string):Promise<PlotQuota>{
    if(!supabase)throw new Error('Supabase unavailable');
    const {data,error}=await supabase.rpc('farm_plot_quota',{p_map:map??null}).abortSignal(AbortSignal.timeout(5000));
    if(error)throw error;
    if(!data||!Number.isInteger(data.limit)||!Number.isInteger(data.otherTilled)||!Number.isInteger(data.otherPlanted)||data.otherTilled<0||data.otherPlanted<0)throw new Error('ไม่สามารถตรวจโควตาพื้นที่ได้');
    return data as PlotQuota;
  }
  async fieldBatch(target:string,action:'hoe'|'seed',tiles:Array<{col:number;row:number}>,seed:string,hoe:HoeId,resetToken?:string):Promise<{actor:FarmSnapshot;plots:FarmSnapshot['plots'];plotRevision?:number;serverNow?:number;quota:PlotQuota;applied:Array<{col:number;row:number}>;skipped:Array<{col:number;row:number;reason:string}>}>{
    if(!supabase)throw new Error('Supabase unavailable');
    const {data,error}=await supabase.rpc('coop_field_batch',{target,p_action:action,p_tiles:tiles,p_seed:seed,p_hoe:hoe,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(10000));
    if(error)throw error;
    if(!data?.actor||!Array.isArray(data.plots)||!data.quota||!Array.isArray(data.applied)||!Array.isArray(data.skipped))throw new Error('Unconfirmed field response');
    return data;
  }
  async harvestBatch(target:string,tiles:HarvestIntent[],resetToken?:string):Promise<{actor:FarmSnapshot;plots:FarmSnapshot['plots'];plotRevision?:number;serverNow?:number;harvested:Array<HarvestIntent&{quantity:number;credited:boolean}>;skipped:Array<HarvestIntent&{reason:string}>}>{
    if(!supabase)throw new Error('Supabase unavailable');
    const {data,error}=await supabase.rpc('coop_harvest_batch',{target,p_tiles:tiles,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(10000));
    if(error)throw error;
    if(!data?.actor||!Array.isArray(data.plots)||!Array.isArray(data.harvested)||!Array.isArray(data.skipped))throw new Error('Unconfirmed harvest response');
    return data;
  }
  async waterBatch(target:string,tiles:HarvestIntent[],resetToken?:string):Promise<{plots:FarmSnapshot['plots'];plotRevision?:number;watered:HarvestIntent[];skipped:Array<HarvestIntent&{reason:string}>}>{
    if(!supabase)throw new Error('Supabase unavailable');
    const {data,error}=await supabase.rpc('coop_water_batch',{target,p_tiles:tiles,p_reset_token:resetToken??null}).abortSignal(AbortSignal.timeout(10000));
    if(error)throw error;
    if(!Array.isArray(data?.plots)||!Array.isArray(data.watered)||!Array.isArray(data.skipped))throw new Error('Unconfirmed water response');
    return data;
  }
  async userId():Promise<string>{if(!supabase)throw new Error('Supabase unavailable');const {data:{user},error}=await supabase.auth.getUser();if(error||!user)throw new Error('กรุณาเข้าสู่ระบบ');return user.id;}
  async ownRoom():Promise<string|null>{const id=await this.userId();const {data,error}=await supabase!.from('coop_rooms').select('owner_id').eq('owner_id',id).maybeSingle();if(error)throw error;return data?.owner_id??null;}
  async openRoom():Promise<string>{const id=await this.userId();const {error}=await supabase!.from('coop_rooms').upsert({owner_id:id});if(error)throw error;const touch=await supabase!.rpc('coop_touch');if(touch.error)throw touch.error;return id;}
  async closeRoom():Promise<void>{const id=await this.userId();const {error}=await supabase!.from('coop_rooms').delete().eq('owner_id',id);if(error)throw error;}
  async joinRoom(id:string):Promise<FarmSnapshot>{if(!supabase)throw new Error('Supabase unavailable');const {error}=await supabase.rpc('coop_join',{target:id});if(error)throw error;const snapshot=await this.visitFarm(id);if(!snapshot)throw new Error('ไม่พบฟาร์ม');return snapshot;}
  async leaveRoom(id:string):Promise<void>{const {error}=await supabase!.rpc('coop_leave',{target:id});if(error)throw error;}
  async requestCoop(id:string,tool:Tool,col:number,row:number,seed:string):Promise<void>{if(!supabase)throw new Error('Supabase unavailable');const {error}=await supabase.rpc('coop_request',{target:id,action:tool,tile_col:col,tile_row:row,seed});if(error)throw error;}
  async commands(owner:string):Promise<Array<{id:string;tool:Tool;col:number;row:number;seed_id:string|null}>>{const {data,error}=await supabase!.from('coop_commands').select('id,tool,col,row,seed_id').eq('owner_id',owner).order('created_at').limit(20);if(error)throw error;return data as Array<{id:string;tool:Tool;col:number;row:number;seed_id:string|null}>;}
  async acknowledge(id:string):Promise<void>{const {error}=await supabase!.from('coop_commands').delete().eq('id',id);if(error)throw error;}
  async accountInfo():Promise<{username:string;userId:string;createdAt:string;isAdmin:boolean}> {
    if(!supabase)throw new Error('Supabase is not configured.');
    const {data:{user},error}=await supabase.auth.getUser();if(error)throw error;if(!user)throw new Error('กรุณาเข้าสู่ระบบอีกครั้ง');
    const {data:profile,error:profileError}=await supabase.from('profiles').select('username,is_admin').eq('id',user.id).single();if(profileError)throw profileError;
    return {username:profile.username,userId:user.id,createdAt:user.created_at,isAdmin:profile.is_admin===true};
  }
  async changePassword(currentPassword:string,newPassword:string):Promise<void> {
    if(!supabase)throw new Error('Supabase is not configured.');
    if(newPassword.length<8)throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
    if(currentPassword===newPassword)throw new Error('รหัสผ่านใหม่ต้องต่างจากรหัสผ่านเดิม');
    const {error}=await supabase.auth.updateUser({password:newPassword,current_password:currentPassword});if(error)throw error;
  }
  async isCurrentUserAdmin():Promise<boolean>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const {data:{user},error:authError}=await supabase.auth.getUser();if(authError)throw authError;if(!user)return false;
    const {data,error}=await supabase.from('profiles').select('is_admin').eq('id',user.id).maybeSingle();if(error)throw error;return data?.is_admin===true;
  }
  async cropCatalog():Promise<CropRuntimeCatalog>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const {data,error}=await supabase.from('crop_settings').select('crop_id,seed_price,sell_price,growth_minutes,yield_multiplier');if(error)throw error;
    const catalog=structuredClone(DEFAULT_CROP_CATALOG);
    for(const row of (data??[]) as CropSettingRow[])if(row.crop_id in catalog)catalog[row.crop_id]={seedPrice:Number(row.seed_price),sellPrice:Number(row.sell_price),growthMinutes:Number(row.growth_minutes),yieldMultiplier:Number(row.yield_multiplier)};
    return catalog;
  }
  async updateCropSetting(cropId:CropId,setting:{seedPrice:number;sellPrice:number;growthMinutes:number;yieldMultiplier:number}):Promise<void>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const values=[setting.seedPrice,setting.sellPrice,setting.growthMinutes,setting.yieldMultiplier];if(values.some(value=>!Number.isFinite(value)||value<0)||setting.growthMinutes<=0||setting.yieldMultiplier<=0)throw new Error('กรุณากรอกค่าตัวเลขที่ถูกต้อง');
    const {error}=await supabase.from('crop_settings').upsert({crop_id:cropId,seed_price:setting.seedPrice,sell_price:setting.sellPrice,growth_minutes:setting.growthMinutes,yield_multiplier:setting.yieldMultiplier,updated_at:new Date().toISOString()},{onConflict:'crop_id'});if(error)throw error;
  }
  async cropLevelCatalog():Promise<CropLevelCatalog>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const {data,error}=await supabase.from('crop_level_settings').select('crop_id,level,seed_price,sell_price,growth_minutes,yield_multiplier');if(error)throw error;
    const catalog:CropLevelCatalog={};
    for(const row of (data??[]) as CropLevelSettingRow[])if(CROPS.some(crop=>crop.id===row.crop_id)&&row.level>=1&&row.level<=5)catalog[`${row.crop_id}-lv${row.level}`]={seedPrice:Number(row.seed_price),sellPrice:Number(row.sell_price),growthMinutes:Number(row.growth_minutes),yieldMultiplier:Number(row.yield_multiplier)};
    return catalog;
  }
  async updateCropLevelSetting(cropId:CropId,level:number,setting:{seedPrice:number;sellPrice:number;growthMinutes:number;yieldMultiplier:number}):Promise<void>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const values=[setting.seedPrice,setting.sellPrice,setting.growthMinutes,setting.yieldMultiplier];if(!Number.isInteger(level)||level<1||level>5||values.some(value=>!Number.isFinite(value)||value<0)||setting.growthMinutes<=0||setting.yieldMultiplier<=0)throw new Error('กรุณากรอกค่าตัวเลขที่ถูกต้อง');
    const {error}=await supabase.from('crop_level_settings').upsert({crop_id:cropId,level,seed_price:setting.seedPrice,sell_price:setting.sellPrice,growth_minutes:setting.growthMinutes,yield_multiplier:setting.yieldMultiplier,updated_at:new Date().toISOString()},{onConflict:'crop_id,level'});if(error)throw error;
  }
  async hoePrices():Promise<Record<HoeId,number>>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const {data,error}=await supabase.from('hoe_settings').select('hoe_id,price');if(error)throw error;
    const prices:Record<HoeId,number>={stone:HOES.stone.price,iron:HOES.iron.price,diamond:HOES.diamond.price};
    for(const row of (data??[]) as HoeSettingRow[])if(row.hoe_id in HOES)prices[row.hoe_id]=Number(row.price);
    return prices;
  }
  async updateHoePrice(hoeId:HoeId,price:number):Promise<void>{
    if(!supabase)throw new Error('Supabase is not configured.');if(!Number.isSafeInteger(price)||price<0)throw new Error('ราคาต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
    const {error}=await supabase.from('hoe_settings').upsert({hoe_id:hoeId,price,updated_at:new Date().toISOString()},{onConflict:'hoe_id'});if(error)throw error;
  }
  async animalSettings():Promise<AnimalSettings>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const {data,error}=await supabase.from('animal_settings').select('animal_id,price,production_minutes,sell_price,feed_crop_cost');if(error)throw error;
    const result=structuredClone(DEFAULT_ANIMAL_SETTINGS);
    for(const row of (data??[]) as AnimalSettingRow[])if(row.animal_id in result)result[row.animal_id]={price:Number(row.price),productionMinutes:Number(row.production_minutes),sellPrice:Number(row.sell_price),feedCropCost:Number(row.feed_crop_cost)};
    return result;
  }
  async updateAnimalSetting(kind:AnimalKind,setting:{price:number;productionMinutes:number;sellPrice:number;feedCropCost:number}):Promise<void>{
    if(!supabase)throw new Error('Supabase is not configured.');
    if(!Number.isSafeInteger(setting.feedCropCost)||setting.feedCropCost<1||setting.feedCropCost>2147483647||!Number.isSafeInteger(setting.price)||setting.price<0||!Number.isSafeInteger(setting.sellPrice)||setting.sellPrice<0||!Number.isFinite(setting.productionMinutes)||setting.productionMinutes<=0)throw new Error('กรุณากรอกราคาเป็นจำนวนเต็มและเวลาผลผลิตมากกว่า 0 นาที');
    const {error}=await supabase.from('animal_settings').upsert({animal_id:kind,price:setting.price,production_minutes:setting.productionMinutes,sell_price:setting.sellPrice,feed_crop_cost:setting.feedCropCost,updated_at:new Date().toISOString()},{onConflict:'animal_id'});if(error)throw error;
  }
  async adjustPlayerGold(username:string,delta:number):Promise<number>{
    if(!supabase)throw new Error('Supabase is not configured.');if(!Number.isSafeInteger(delta)||delta===0)throw new Error('ระบุจำนวนเหรียญเป็นจำนวนเต็มที่ไม่ใช่ศูนย์');
    const {data,error}=await supabase.rpc('admin_adjust_player_gold',{target_username:username.trim().toLowerCase(),gold_delta:delta});if(error)throw error;return Number(data);
  }
  async playerGold(username:string):Promise<number|null>{
    if(!supabase)throw new Error('Supabase is not configured.');const profile=await this.findUser(username);if(!profile)return null;
    const {data,error}=await supabase.from('farms').select('snapshot').eq('owner_id',profile.id).maybeSingle();if(error)throw error;return data?Number((data.snapshot as Partial<FarmSnapshot>).gold??0):0;
  }
  async findUser(username:string):Promise<{id:string;username:string}|null>{
    if(!supabase)throw new Error('Supabase is not configured.');const name=usernameEmail(username).split('@')[0]!;
    const {data,error}=await supabase.from('profiles').select('id,username').eq('username',name).maybeSingle();if(error)throw error;return data;
  }
  async searchFriendUsernames(query:string,signal:AbortSignal):Promise<string[]>{
    if(!supabase||!/^[a-z0-9_]{3,20}$/.test(query))return [];
    const {data,error}=await supabase.rpc('farm_search_friend_usernames',{p_query:query}).abortSignal(signal);
    if(error)throw error;
    return Array.isArray(data)?data.map(row=>row.username).filter((name):name is string=>typeof name==='string').slice(0,8):[];
  }
  async requestFriend(username:string,expectedId?:string):Promise<{username:string;status:'sent'|'pending'|'accepted'|'incoming'}>{
    if(!supabase)throw new Error('ยังไม่ได้เชื่อมต่อระบบเพื่อน');
    const {data:{user},error:authError}=await supabase.auth.getUser();
    if(authError||!user)throw new Error('กรุณาเข้าสู่ระบบก่อนเพิ่มเพื่อน');
    const friend=await this.findUser(username);
    if(expectedId&&friend?.id!==expectedId)throw new Error("ไม่พบผู้เล่นรายนี้ กรุณาลองใหม่");
    if(!friend)throw new Error('ไม่พบชื่อผู้ใช้นี้ กรุณาตรวจสอบอีกครั้ง');
    if(friend.id===user.id)throw new Error('ไม่สามารถเพิ่มตัวเองเป็นเพื่อนได้');
    const me=user.id,other=friend.id;
    const existing=async():Promise<'pending'|'accepted'|'incoming'|null>=>{
      const {data,error}=await supabase!.from('friend_requests').select('sender_id,recipient_id,status')
        .or(`and(sender_id.eq.${me},recipient_id.eq.${other}),and(sender_id.eq.${other},recipient_id.eq.${me})`);
      if(error)throw error;
      const rows=data??[];
      if(rows.some(row=>row.status==='accepted'))return 'accepted';
      if(rows.some(row=>row.status==='pending'&&row.recipient_id===me))return 'incoming';
      if(rows.some(row=>row.status==='pending'&&row.sender_id===me))return 'pending';
      return null;
    };
    const status=await existing();
    if(status)return {username:friend.username,status};
    const {error}=await supabase.from('friend_requests').insert({sender_id:me,recipient_id:other});
    if(!error)return {username:friend.username,status:'sent'};
    // A double click, another tab or a lost reply may leave an existing row.
    // Do not claim success unless the database actually confirms that row.
    const confirmed=await existing().catch(()=>null);
    if(confirmed)return {username:friend.username,status:confirmed};
    throw new Error('ส่งคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }
  async friendOverview():Promise<{incoming:Array<{id:string;requestId:string;username:string}>;outgoing:Array<{id:string;username:string}>;accepted:Array<{id:string;username:string;roomOpen:boolean|null}>}>{
    if(!supabase)throw new Error('ยังไม่ได้เชื่อมต่อระบบเพื่อน');
    const me=await this.userId();
    const {data,error}=await supabase.from('friend_requests').select('id,sender_id,recipient_id,status').or(`sender_id.eq.${me},recipient_id.eq.${me}`);
    if(error)throw error;
    const rows=data??[],ids=[...new Set(rows.map(row=>row.sender_id===me?row.recipient_id:row.sender_id))];
    const empty={incoming:[],outgoing:[],accepted:[]};
    if(!ids.length)return empty;
    const profiles=await supabase.from('profiles').select('id,username').in('id',ids);
    if(profiles.error)throw profiles.error;
    const acceptedIds=[...new Set(rows.filter(r=>r.status==='accepted').map(r=>r.sender_id===me?r.recipient_id:r.sender_id))];
    // One room-status query on opening/refreshing the tab. No background polling.
    let open:Set<string>|null=null;
    if(acceptedIds.length){const rooms=await supabase.from('coop_rooms').select('owner_id').in('owner_id',acceptedIds);if(!rooms.error&&Array.isArray(rooms.data))open=new Set(rooms.data.map(r=>r.owner_id));}
    const names=new Map((profiles.data??[]).map(r=>[r.id,r.username]));
    const incoming:Array<{id:string;requestId:string;username:string}>=[],outgoing:Array<{id:string;username:string}>=[],accepted:Array<{id:string;username:string;roomOpen:boolean|null}>=[];
    for(const id of ids){
      const username=names.get(id);if(!username)continue;
      const own=rows.filter(r=>r.sender_id===id||r.recipient_id===id);
      if(acceptedIds.includes(id))accepted.push({id,username,roomOpen:open===null?null:open.has(id)});
      else if(own.some(r=>r.status==='pending'&&r.sender_id===id)){
        const request=own.find(r=>r.status==='pending'&&r.sender_id===id)!;incoming.push({id,username,requestId:request.id});
      }else if(own.some(r=>r.status==='pending'&&r.recipient_id===id))outgoing.push({id,username});
    }
    for(const group of [incoming,outgoing,accepted])group.sort((a,b)=>a.username.localeCompare(b.username));
    return {incoming,outgoing,accepted};
  }
  async friends():Promise<Array<{id:string;username:string}>>{
    if(!supabase)throw new Error('Supabase is not configured.');const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error('Sign in first.');
    const {data,error}=await supabase.from('friend_requests').select('sender_id,recipient_id,status').eq('status','accepted').or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`);if(error)throw error;
    const ids=(data??[]).map(row=>row.sender_id===user.id?row.recipient_id:row.sender_id);if(!ids.length)return[];const result=await supabase.from('profiles').select('id,username').in('id',ids);if(result.error)throw result.error;return result.data??[];
  }
  async pendingRequests():Promise<Array<{id:string;username:string}>>{
    if(!supabase)throw new Error('Supabase is not configured.');const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error('Sign in first.');
    const {data,error}=await supabase.from('friend_requests').select('id,sender_id').eq('recipient_id',user.id).eq('status','pending');if(error)throw error;if(!data?.length)return[];
    const profiles=await supabase.from('profiles').select('id,username').in('id',data.map(row=>row.sender_id));if(profiles.error)throw profiles.error;return data.flatMap(row=>{const p=profiles.data.find(item=>item.id===row.sender_id);return p?[{id:row.id,username:p.username}]:[];});
  }
  async acceptFriend(requestId:string):Promise<void>{
    if(!supabase)throw new Error('ยังไม่ได้เชื่อมต่อระบบเพื่อน');
    const {data,error}=await supabase.from('friend_requests').update({status:'accepted'}).eq('id',requestId).select('id,status').maybeSingle();
    if(error)throw error;
    if(data?.status==='accepted')return;
    const existing=await supabase.from('friend_requests').select('id,status').eq('id',requestId).maybeSingle();
    if(existing.error||existing.data?.status!=='accepted')throw new Error('ไม่พบคำขอที่สามารถตอบรับได้');
  }
  async visitFarm(ownerId:string):Promise<FarmSnapshot|null>{
    if(!supabase)throw new Error('Supabase is not configured.');const {data,error}=await supabase.from('farms').select('snapshot').eq('owner_id',ownerId).maybeSingle();if(error)throw error;return (data?.snapshot as FarmSnapshot|undefined)??null;
  }
  async signUp(username: string, password: string): Promise<boolean> {
    if (!supabase) throw new Error('Supabase is not configured.');
    if(password.length<8)throw new Error('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
    const { data,error } = await supabase.auth.signUp({ email:usernameEmail(username), password }); if (error) throw error;return !!data.session;
  }
  async signIn(username: string, password: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.signInWithPassword({ email:usernameEmail(username), password }); if (error) throw error;
  }
  async signOut(): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const userId=await stopOnlinePresence(true);
    const {error}=await supabase.auth.signOut();
    if(error){if(userId)startOnlinePresence(supabase,userId);throw error;}
  }
  async save(snapshot: FarmSnapshot, source?:string,signal?:AbortSignal): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
    // The session is a local readiness check only. The RPC verifies the JWT
    // and auth.uid() server-side for every save; no extra /auth/v1/user request.
    const { data: { session }, error: authError } = await supabase.auth.getSession();
    if (authError || !session?.user) throw new Error('Sign in before saving your farm.');
    const query=supabase.rpc('save_game_farm',{state:snapshot,source:source??''});
    const {error}=await (signal?query.abortSignal(signal):query);
    if (error) throw error;
  }
  async load(): Promise<FarmSnapshot | null> {
    if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Sign in before loading your farm.');
    const { data, error } = await supabase.from('farms').select('snapshot').eq('owner_id', user.id).maybeSingle();
    if (error) throw error;
    return (data?.snapshot as FarmSnapshot | undefined) ?? null;
  }
}
