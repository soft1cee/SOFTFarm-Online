import './bulkQuantity.css';

type QuantityResult={kind:'valid';quantity:number}|{kind:'high'}|{kind:'invalid'};
export function parseBulkQuantity(raw:string,maximum:number):QuantityResult{
  // A quantity must be an integer. Avoid permissive parsing of exponent,
  // decimal, signed or partially typed values, including pasted input.
  if(!/^[0-9]+$/.test(raw.trim()))return{kind:'invalid'};
  const quantity=Number(raw.trim());
  if(quantity>maximum)return{kind:'high'};
  return Number.isSafeInteger(quantity)&&quantity>=1?{kind:'valid',quantity}:{kind:'invalid'};
}

/** Local-only quantity editor. The existing purchase callback still performs
 * authoritative balance/price checks and idempotent server purchase. */
export function bindBulkQuantity(form:HTMLFormElement,maximum:number,unitPrice:number,purchase:(quantity:number)=>void):void{
  const number=form.querySelector<HTMLInputElement>('#shop-buy-number')!;
  const slider=form.querySelector<HTMLInputElement>('#shop-buy-quantity')!;
  const output=form.querySelector<HTMLOutputElement>('output')!;
  const total=form.querySelector<HTMLElement>('.market-total')!;
  const note=form.querySelector<HTMLElement>('.commerce-buy-note')!;
  const buy=form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const max=form.querySelector<HTMLButtonElement>('[data-max]')!;
  let quantity=maximum?1:0;
  // A click that originally hit a disabled button may blur the field, thereby
  // normalizing and enabling it before mouseup. Never purchase in that gesture.
  let needsFreshConfirmation=false;
  const fmt=(n:number)=>n.toLocaleString('th-TH');
  const limitNote=()=>maximum<999
    ?'ซื้อได้สูงสุด '+fmt(maximum)+' ชิ้น (เงินไม่พอ)'
    :'ซื้อได้สูงสุด 999 ชิ้นต่อครั้ง';
  const paintNote=(message:string,invalid:boolean)=>{
    number.setAttribute('aria-invalid',String(invalid));
    note.textContent=message;note.hidden=!message;
    note.classList.toggle('invalid',invalid);
  };
  const paintValid=(value:number,noteText='',rewrite=true)=>{
    quantity=value;
    if(rewrite)number.value=String(value);
    slider.value=String(value);output.value=fmt(value);
    total.textContent=maximum?'จ่ายทั้งหมด '+fmt(value*unitPrice)+' เหรียญ':'เหรียญไม่พอ';
    buy.disabled=!maximum;paintNote(noteText,false);
  };
  const paintInvalid=(result:QuantityResult)=>{
    quantity=0;buy.disabled=true;output.value='—';
    total.textContent='กรุณาระบุจำนวนที่ถูกต้อง';
    paintNote(result.kind==='high'?limitNote():'กรุณากรอกจำนวนเต็มตั้งแต่ 1 ถึง '+fmt(maximum)+' ชิ้น',true);
  };
  const finalize=()=>{
    if(!maximum)return;
    const result=parseBulkQuantity(number.value,maximum);
    if(result.kind==='high'){
      needsFreshConfirmation=true;
      paintValid(maximum,limitNote());
    }else if(result.kind==='valid'){
      // Retain the visible limit explanation after an Enter clamp, even if
      // focus moves again before the next deliberate confirmation.
      paintValid(result.quantity,needsFreshConfirmation?note.textContent??'':'');
    }else paintInvalid(result);
  };
  number.oninput=()=>{
    if(!maximum)return;
    needsFreshConfirmation=false;
    const result=parseBulkQuantity(number.value,maximum);
    if(result.kind==='valid')paintValid(result.quantity,'',false);
    else paintInvalid(result);
  };
  number.onblur=finalize;
  // Works even outside FarmScene's keyboard-capture handler. The scene also
  // blurs this specific field on Enter before Phaser can intercept it.
  number.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();finalize();number.blur();}};
  slider.oninput=()=>{needsFreshConfirmation=false;paintValid(Number(slider.value));};
  max.onclick=()=>{if(maximum){needsFreshConfirmation=false;paintValid(maximum);}};
  buy.onpointerdown=()=>{needsFreshConfirmation=false;};
  buy.onkeydown=event=>{if(event.key==='Enter'||event.key===' ')needsFreshConfirmation=false;};
  form.onsubmit=event=>{
    // Implicit mobile keyboard submit is never a purchase.
    event.preventDefault();finalize();number.blur();
  };
  buy.onclick=event=>{
    event.preventDefault();
    // Browser implicit submit can synthesize a click with detail=0; a real
    // keyboard confirmation is allowed only when the button itself has focus.
    if(event.detail===0&&document.activeElement!==buy){finalize();number.blur();return;}
    if(needsFreshConfirmation)return;
    const result=parseBulkQuantity(number.value,maximum);
    if(result.kind!=='valid'||quantity!==result.quantity)return;
    purchase(quantity);
  };
  paintValid(quantity);
}
