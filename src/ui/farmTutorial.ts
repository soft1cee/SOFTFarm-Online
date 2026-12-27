import './farmTutorial.css';
import { createTutorialGuide, type TutorialPlotGuide } from './tutorialGuide';
type Action='hoe'|'seed'|'water'|'harvest'|'sell'|'buy';
type State={step:number;active:boolean};
const STEPS=[
  {title:'พรวนดินครั้งแรก',body:'เลือกจอบ (1) แล้วคลิกหรือแตะช่องดินในเขตแปลงผัก หากยืนอยู่ตรงช่อง กด Space หรือปุ่มใช้ได้'},
  {title:'ปลูกเมล็ด',body:'เลือกเมล็ด (2) จากแถบเครื่องมือ แล้วคลิกหรือแตะดินที่พรวนแล้ว มีเมล็ดหลายชนิดให้เลือกเมื่อมีในกระเป๋า'},
  {title:'รดน้ำให้พืช',body:'เลือกบัวรดน้ำ (3) แล้วใช้กับต้นที่เพิ่งปลูก รดครั้งเดียวเพื่อเริ่มนับเวลา ฝนช่วยรดน้ำให้ได้โดยอัตโนมัติ'},
  {title:'เก็บเกี่ยวผลผลิต',body:'รอเวลาพืชเติบโต ดูเวลาจากแถบเครื่องมือ เมื่อต้นพร้อม เลือกเก็บเกี่ยว (4) แล้วคลิกหรือแตะต้นของคุณ'},
  {title:'นำผลผลิตไปขาย',body:'กดตลาด 🪙 ทางขวา เลือกผลผลิต กดขาย เลือกจำนวน แล้วกดยืนยันขายเพื่อรับเหรียญ'},
  {title:'ซื้อเมล็ดมาปลูกต่อ',body:'เปิดร้านค้า 🛒 (B) เลือกหมวดเมล็ดและชนิดที่ต้องการ กดซื้อ เลือกจำนวน แล้วกดยืนยันซื้อ'},
  {title:'รู้จักจำนวนครั้งใช้จอบ',body:'พรวนดินหนึ่งช่องใช้จอบ 1 ครั้ง ดูจำนวนที่เหลือในกระเป๋า (T) เมื่อจอบหมด ซื้อจอบชนิดเดิมใหม่ที่ร้านค้า > อุปกรณ์ หรือเลือกจอบชนิดอื่นที่มีอยู่ ไม่ต้องซื้อจอบตอนนี้'},
  {title:'พร้อมทำฟาร์มแล้ว!',body:'ทำฟาร์มได้ตามใจ คู่มือนี้เปิดอ่านซ้ำได้ทุกเมื่อจากเมนูบัญชี'}
] as const;
const ACTIONS:Action[]=['hoe','seed','water','harvest','sell','buy'];
let active:ReturnType<typeof createTutorial>|undefined;
function createTutorial(accountId:string,isNew:boolean,plotGuide?:TutorialPlotGuide){
  const storageKey='softfarm:tutorial:v1:'+accountId;
  let state:State={step:0,active:isNew};
  try{const stored=JSON.parse(localStorage.getItem(storageKey)??'null');if(stored&&Number.isInteger(stored.step)&&stored.step>=0&&stored.step<STEPS.length&&typeof stored.active==='boolean')state={step:stored.step,active:stored.active};}catch{/* storage unavailable */}
  const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{/* optional local progress */}};
  const card=document.createElement('aside');card.id='farm-tutorial';card.setAttribute('aria-labelledby','tutorial-heading');card.innerHTML=`<header><span>🌱 คู่มือเริ่มเล่น</span><small data-progress></small><button type="button" data-pause aria-label="พักคู่มือ">×</button></header><div class="tutorial-copy" aria-live="polite"><h2 id="tutorial-heading"></h2><p data-instruction></p></div><div class="tutorial-controls"><button type="button" data-skip>ข้ามขั้นนี้</button><button type="button" data-finish>เข้าใจแล้ว</button><button type="button" data-shortcuts aria-expanded="false">ปุ่มลัด</button><button type="button" data-hide title="เปิดเรียนต่อได้จากเมนูบัญชี">ข้ามคู่มือ</button></div><div class="tutorial-reference" hidden><h3>การควบคุมบนคอมพิวเตอร์</h3><dl><dt>W A S D / ลูกศร</dt><dd>เดิน</dd><dt>Space</dt><dd>ใช้เครื่องมือที่เลือกตรงตัวละคร</dd><dt>คลิกซ้าย / ลาก</dt><dd>ใช้เครื่องมือบนช่องหรือสัตว์ที่เลือก ลากทำงานหลายช่องได้เมื่อรองรับ</dd><dt>1–7</dt><dd>เลือกเครื่องมือตามเลขบนแถบ (1 จอบ, 2 เมล็ด, 3 รดน้ำ, 4 เก็บเกี่ยว; ช่องถัดไปขึ้นกับการปลดล็อกเล้า ไอเทมขโมยพืช และเบ็ด)</dd><dt>B</dt><dd>ร้านค้า</dd><dt>T</dt><dd>กระเป๋า</dd><dt>G</dt><dd>อันดับผู้เล่น</dd><dt>E</dt><dd>ตกปลา เมื่อเลือกเบ็ดและอยู่ใกล้บ่อ</dd><dt>/</dt><dd>เปิดช่องพิมพ์แชต</dd><dt>Enter</dt><dd>ส่งข้อความในช่องแชต</dd><dt>Esc</dt><dd>ปิดหน้าต่างบัญชีหรือร้านค้า และเมนูที่ใช้หน้าต่างนี้</dd><dt>หมุนล้อเมาส์</dt><dd>ซูมกล้อง</dd></dl><h3>มือถือและแท็บเล็ต</h3><p>ใช้ปุ่มทิศทางเพื่อเดิน แตะช่องหรือปุ่ม “ใช้” เพื่อใช้เครื่องมือ แตะเครื่องมือและเมนูที่แสดงบนหน้าจอแทนคีย์ลัด สำหรับตกปลาให้แตะปุ่มตกปลาเมื่อมีเบ็ด</p></div>`;
  const entry=document.createElement('button');entry.type='button';entry.id='farm-tutorial-open';entry.textContent='📖 คู่มือการเล่น / ปุ่มลัด';
  const account=document.querySelector('#account-modal .account-card');
  account?.querySelector('header')?.after(entry);document.body.append(card);
  const progress=card.querySelector<HTMLElement>('[data-progress]')!,heading=card.querySelector('h2')!,instruction=card.querySelector<HTMLElement>('[data-instruction]')!,skip=card.querySelector<HTMLButtonElement>('[data-skip]')!,finish=card.querySelector<HTMLButtonElement>('[data-finish]')!,shortcuts=card.querySelector<HTMLButtonElement>('[data-shortcuts]')!,reference=card.querySelector<HTMLElement>('.tutorial-reference')!;
  const guide=createTutorialGuide(card,()=>state,plotGuide);
  const render=()=>{
    const final=state.step===STEPS.length-1;card.hidden=!state.active;
    card.dataset.step=String(state.step);progress.textContent=final?'เสร็จแล้ว':(state.step+1)+' / '+(STEPS.length-1);
    heading.textContent=STEPS[state.step]!.title;instruction.textContent=STEPS[state.step]!.body;
    skip.hidden=state.step>=6;finish.hidden=state.step<6;finish.textContent=final?'ปิดคู่มือ':'เข้าใจแล้ว';
    entry.textContent=state.step===STEPS.length-1?'📖 ทบทวนวิธีเล่น / ปุ่มลัด':'📖 คู่มือการเล่น / ปุ่มลัด';save();guide.refresh();
  };
  const pause=()=>{state.active=false;reference.hidden=true;shortcuts.setAttribute('aria-expanded','false');render();};
  const advance=()=>{state.step=Math.min(STEPS.length-1,state.step+1);render();};
  entry.onclick=()=>{
    if(state.step===STEPS.length-1)state.step=0;
    state.active=true;
    const modal=document.querySelector<HTMLElement>('#account-modal');if(modal)modal.hidden=true;
    (document.activeElement as HTMLElement|null)?.blur();render();
  };
  skip.onclick=advance;finish.onclick=()=>state.step===STEPS.length-1?pause():advance();
  card.querySelector<HTMLButtonElement>('[data-pause]')!.onclick=pause;
  card.querySelector<HTMLButtonElement>('[data-hide]')!.onclick=pause;
  shortcuts.onclick=()=>{reference.hidden=!reference.hidden;shortcuts.setAttribute('aria-expanded',String(!reference.hidden));guide.refresh();};
  render();
  return { record(action:Action,watered=false){
      if(!state.active||ACTIONS[state.step]!==action)return;
      advance();
      if(action==='seed'&&watered){advance();instruction.textContent='ฝนช่วยรดน้ำให้แล้ว! '+STEPS[state.step]!.body;}
    },destroy(){guide.destroy();card.remove();entry.remove();}
  };
}
export function initFarmTutorial(accountId:string,isNew:boolean,plotGuide?:TutorialPlotGuide):void {destroyFarmTutorial();active=createTutorial(accountId,isNew,plotGuide);}
export function recordTutorialAction(action:Action,watered=false):void {active?.record(action,watered);}
export function destroyFarmTutorial():void {active?.destroy();active=undefined;}
