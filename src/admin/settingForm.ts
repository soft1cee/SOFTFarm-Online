/** Price/production settings are saved per item; unchanged values never send writes. */
export function bindSettingForm(form:HTMLFormElement, save:()=>Promise<void>):void {
  const button=form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const inputs=[...form.querySelectorAll<HTMLInputElement>('input[type=number]')];
  let saved=inputs.map(input=>input.value), busy=false;
  const footer=document.createElement('div');footer.className='admin-setting-footer';
  const status=document.createElement('span');status.setAttribute('role','status');
  const reset=document.createElement('button');reset.type='button';reset.textContent='คืนค่า';
  button.before(footer);footer.append(status,reset,button);
  const changed=()=>inputs.some((input,i)=>input.value!==saved[i]);
  const paint=()=>{const dirty=changed();form.dataset.dirty=String(dirty);button.disabled=busy||!dirty;reset.hidden=!dirty;reset.disabled=busy;};
  form.addEventListener('input',event=>{if(inputs.includes(event.target as HTMLInputElement)){status.textContent=changed()?'ยังไม่บันทึก':'';status.className='';paint();}});
  reset.onclick=()=>{inputs.forEach((input,i)=>input.value=saved[i]!);status.textContent='คืนค่าที่บันทึกแล้ว';status.className='';paint();};
  form.onsubmit=async event=>{
    event.preventDefault();if(busy||!changed()||!form.reportValidity())return;
    busy=true;form.dataset.busy='true';inputs.forEach(input=>input.disabled=true);button.textContent='กำลังบันทึก…';status.textContent='';paint();
    try{await save();saved=inputs.map(input=>input.value);status.textContent='บันทึกแล้ว';status.className='is-success';}
    catch(error){status.textContent=String((error as {message?:string})?.message??error);status.className='is-error';}
    finally{busy=false;form.dataset.busy='false';inputs.forEach(input=>input.disabled=false);button.textContent='บันทึก';paint();}
  };
  paint();
}
