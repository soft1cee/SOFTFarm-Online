import { supabase } from '../services/supabase';
import { isNewPremiumOutfit } from '../simulation/outfits';
export async function readSales():Promise<Record<string,boolean>> {
  if(!supabase)return {};
  const {data,error}=await supabase.from('item_sale_settings').select('item_id,enabled');
  if(error)throw error;
  return Object.fromEntries((data??[]).map(r=>[r.item_id,r.enabled]));
}
export function mountSaleSettings(host:HTMLElement,settings:Record<string,boolean>):void {
  for(const row of host.querySelectorAll<HTMLElement>('[data-sale]')){
    const controls=document.createElement('div');controls.className='admin-sale-controls';
    row.querySelector('.admin-setting-footer')?.before(controls);
    const caption=document.createElement('small');caption.textContent='สถานะร้านค้า · บันทึกทันที';controls.append(caption);
    for(const id of row.dataset.sale!.split(' ')){
      const label=document.createElement('label');label.className='sale-toggle';
      const checkbox=document.createElement('input');checkbox.type='checkbox';const newHouse=/^house:house-(6|7|8|9|10)$/.test(id);checkbox.checked=newHouse||id==='gear:fashion-gacha'||(id.startsWith('character:')&&isNewPremiumOutfit(id.slice(10)))?settings[id]===true:settings[id]!==false;
      if((newHouse||id==='gear:fashion-gacha')&&!checkbox.checked&&row.dataset.priceConfigured!=='true'){checkbox.disabled=true;checkbox.title=newHouse?'ตั้งราคาบ้านแล้วบันทึกก่อนเปิดขาย':'ตั้งราคากล่องแล้วบันทึกก่อนเปิดขาย';}
      const name=document.createElement('span');
      const paint=()=>name.textContent=(id.startsWith('product:')?(row.dataset.crop?'รับซื้อผลผลิตทุกระดับ':'รับซื้อผลผลิต'):'เปิดขาย')+' · '+(checkbox.checked?'เปิด':'ปิด');
      paint();label.append(checkbox,name);controls.append(label);
      const feedback=document.createElement('small');feedback.setAttribute('role','status');controls.append(feedback);
      checkbox.onchange=async()=>{
        if(!supabase)return;
        const wanted=checkbox.checked;checkbox.disabled=true;row.dataset.saleBusy='true';paint();feedback.textContent='กำลังบันทึก…';
        try{
          const {error}=await supabase.from('item_sale_settings').upsert({item_id:id,enabled:wanted});
          if(error)throw error;
          feedback.textContent='บันทึกแล้ว';feedback.className='is-success';
        }catch(error){
          checkbox.checked=!wanted;paint();feedback.textContent=String((error as Error).message??error);feedback.className='is-error';
        }finally{checkbox.disabled=false;row.dataset.saleBusy=String(!!controls.querySelector('input:disabled'));}
      };
    }
  }
}
