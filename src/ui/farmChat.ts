import type Phaser from 'phaser';

export const CHAT_MAX_LENGTH=100;
export const CHAT_BUBBLE_MS=5000;
const CHAT_COOLDOWN_MS=800;
export const CHAT_SELF='self';

export function normalizeChat(value:unknown):string {
  return typeof value==='string'
    ? Array.from(value.replace(/[\u0000-\u001f\u007f]/g,' ').trim()).slice(0,CHAT_MAX_LENGTH).join('')
    : '';
}

export class FarmChat {
  private readonly form=document.querySelector<HTMLFormElement>('#farm-chat-form')!;
  private readonly input=document.querySelector<HTMLInputElement>('#farm-chat-input')!;
  private readonly log=document.querySelector<HTMLOListElement>('#farm-chat-log')!;
  private readonly toggle=document.querySelector<HTMLButtonElement>('#farm-chat-toggle')!;
  private readonly controller=new AbortController();
  private bubbles=new Map<string,{text:Phaser.GameObjects.Text;until:number}>();
  private lastSent=new Map<string,number>();

  constructor(private scene:Phaser.Scene,send:(message:string)=>boolean) {
    this.form.addEventListener('submit',event=>{
      event.preventDefault();
      const message=normalizeChat(this.input.value);
      if(!message||!send(message))return;
      this.input.value='';
      this.input.blur();
    },{signal:this.controller.signal});
    this.toggle.addEventListener('click',()=>{
      this.log.hidden=!this.log.hidden;
      this.toggle.setAttribute('aria-expanded',String(!this.log.hidden));
      this.toggle.textContent=this.log.hidden?'แสดงข้อความ':'ย่อข้อความ';
    },{signal:this.controller.signal});
    this.scene.events.once('shutdown',()=>{this.reset();this.controller.abort();});
  }

  isTyping():boolean {return document.activeElement===this.input;}
  focus():void {this.input.focus();}

  setRoom(inRoom:boolean):void {
    document.querySelector('#farm-chat-scope')!.textContent=inRoom?'Co-op':'ฟาร์มตัวเอง';
  }

  show(id:string,sprite:Phaser.GameObjects.Sprite,name:string,value:unknown,now=Date.now()):boolean {
    const message=normalizeChat(value);
    if(!message||now-(this.lastSent.get(id)??-Infinity)<CHAT_COOLDOWN_MS)return false;
    this.lastSent.set(id,now);
    const existing=this.bubbles.get(id);
    existing?.text.destroy();
    const text=this.scene.add.text(0,0,message,{
      fontFamily:'system-ui, sans-serif',fontSize:'13px',color:'#fff3d5',backgroundColor:'#25392c',
      wordWrap:{width:165,useAdvancedWrap:true},align:'center',padding:{x:8,y:5},
    }).setOrigin(.5,1).setResolution(2);
    this.bubbles.set(id,{text,until:now+CHAT_BUBBLE_MS});
    this.position(id,sprite,now);
    const row=document.createElement('li');
    const author=document.createElement('strong');
    author.textContent=name;
    row.append(author,document.createTextNode(' '+message));
    this.log.append(row);
    while(this.log.children.length>12)this.log.firstElementChild?.remove();
    this.log.scrollTop=this.log.scrollHeight;
    return true;
  }

  position(id:string,sprite:Phaser.GameObjects.Sprite,now=Date.now()):void {
    const bubble=this.bubbles.get(id);
    if(!bubble)return;
    if(now>=bubble.until){
      bubble.text.destroy();
      this.bubbles.delete(id);
      return;
    }
    bubble.text.setPosition(sprite.x,sprite.y-sprite.displayHeight-22).setDepth(10000+sprite.y);
  }

  remove(id:string):void {
    this.bubbles.get(id)?.text.destroy();
    this.bubbles.delete(id);
    this.lastSent.delete(id);
  }

  reset():void {
    for(const id of this.bubbles.keys())this.remove(id);
    this.lastSent.clear();
    this.log.replaceChildren();
    this.input.value='';
    this.setRoom(false);
  }
}
