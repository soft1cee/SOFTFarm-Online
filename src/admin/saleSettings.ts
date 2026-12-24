import { supabase } from '../services/supabase';
import { CROPS } from '../simulation/farming';

export const saleItems = [
  ...CROPS.flatMap(c=>Array.from({length:5},(_,i)=>({id:'seed:'+c.id+'-lv'+(i+1),label:'เมล็ด'+c.name+' Lv.'+(i+1)}))),
  ...['stone','iron','diamond'].map((id,i)=>({id:'hoe:'+id,label:['จอบหิน','จอบเหล็ก','จอบเพชร'][i]!})),
  ...['chicken','pig','cow'].map((id,i)=>({id:'animal:'+id,label:['ไก่','หมู','วัว'][i]!})),
  ...CROPS.map(c=>({id:'thief:'+c.id,label:'ที่ขโมด'+c.name})),
  ...['egg','bacon','milk',...CROPS.map(c=>c.id)].map((id,i)=>({id:'product:'+id,label:['ไข่','เบคอน','นมวัว',...CROPS.map(c=>c.name)][i]!})),
];
export async function readSales():Promise<Record<string,boolean>> {
  if(!supabase)return {};
  const {data,error}=await supabase.from('item_sale_settings').select('item_id,enabled');
  if(error)throw error;
  return Object.fromEntries((data??[]).map(r=>[r.item_id,r.enabled]));
}
export async function mountSaleSettings(host:HTMLElement):Promise<void>{
  const section=document.createElement('details');section.className='admin-crop-group';
  const title=document.createElement('summary');title.textContent='เปิด / ปิดการขายรายไอเทม';section.append(title);host.append(section);
  const status=document.createElement('p');section.append(status);
  try{
    const settings=await readSales();
    for(const item of saleItems){
      const label=document.createElement('label');label.className='admin-crop-row';
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=settings[item.id]!==false;
      label.append(checkbox,document.createTextNode(item.label));section.append(label);
      checkbox.onchange=async()=>{
        if(!supabase)return;
        checkbox.disabled=true;
        const {error}=await supabase.from('item_sale_settings').upsert({item_id:item.id,enabled:checkbox.checked});
        if(error)checkbox.checked=!checkbox.checked;
        status.textContent=error?error.message:'บันทึกแล้ว';checkbox.disabled=false;
      };
    }
  }catch(error){status.textContent=String((error as Error).message??error);}
}
