import { supabase } from '../services/supabase';
export async function readSales():Promise<Record<string,boolean>> {
  if(!supabase)return {};
  const {data,error}=await supabase.from('item_sale_settings').select('item_id,enabled');
  if(error)throw error;
  return Object.fromEntries((data??[]).map(r=>[r.item_id,r.enabled]));
}
export async function mountSaleSettings(host:HTMLElement,status:HTMLElement):Promise<void>{
  const settings=await readSales();
  for(const row of host.querySelectorAll<HTMLElement>('[data-sale]')){
    for(const id of row.dataset.sale!.split(' ')){
      const label=document.createElement('label');
      label.className='sale-toggle';
      const checkbox=document.createElement('input');
      checkbox.type='checkbox';
      checkbox.checked=settings[id]!==false;
      label.append(checkbox,id.startsWith('product:')?'รับซื้อผลผลิต':'เปิดขาย');
      row.append(label);
      checkbox.onchange=async()=>{
        if(!supabase)return;
        checkbox.disabled=true;
        try{
          const {error}=await supabase.from('item_sale_settings').upsert({item_id:id,enabled:checkbox.checked});
          if(error)throw error;
          status.textContent='บันทึกสถานะการขายแล้ว';
        }catch(error){
          checkbox.checked=!checkbox.checked;
          status.textContent=String((error as Error).message??error);
        }finally{checkbox.disabled=false;}
      };
    }
  }
}
