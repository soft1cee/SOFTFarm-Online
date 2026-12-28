type Channel='master'|'music'|'ambient'|'effects';
type Effect='hoe'|'seed'|'water'|'harvest'|'feed'|'animal';
const defaults={master:0.65,music:0.25,ambient:0.30,effects:0.55};
const labels={master:'เสียงทั้งหมด',music:'เพลงพื้นหลัง',ambient:'เสียงบรรยากาศ',effects:'เสียงเอฟเฟกต์'};
const storageKey='softfarm.audio.v1';

export class FarmAudio {
  private levels={...defaults};
  private loops={music:new Audio('/assets/audio/farm-music.mp3'),ambient:new Audio('/assets/audio/farm-ambient.mp3')};
  private context?: AudioContext;
  private noise?: AudioBuffer;
  private unlocked=false;
  private active=false;

  constructor(){
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey)??'{}')??{};
      for(const key of Object.keys(defaults) as Channel[]){
        if(typeof saved[key]==='number'&&Number.isFinite(saved[key]))this.levels[key]=Math.max(0,Math.min(1,saved[key]));
      }
    }catch{/* Storage can be disabled. */}
    for(const loop of Object.values(this.loops)){loop.loop=true;loop.preload='none';}
  }

  start=():void=>{
    // Safari may expose only the prefixed constructor, and some embedded
    // engines disable Web Audio. Missing audio must never interrupt gameplay.
    const AudioCtor=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
    if(!this.context&&AudioCtor){try{this.context=new AudioCtor();}catch{/* HTML audio remains usable. */}}
    if(this.context?.state==='suspended')void this.context.resume().catch(()=>{});
    this.unlocked=true;
    this.active=!document.hidden;
    this.mix();
  };

  setActive(active:boolean):void {
    if(this.active===active)return;
    this.active=active;
    this.mix();
  }

  private mix():void {
    for(const key of ['music','ambient'] as const){
      const loop=this.loops[key];
      loop.volume=this.levels.master*this.levels[key];
      if(this.active&&this.unlocked&&loop.volume>0){if(loop.paused)void loop.play().catch(()=>{});}
      else loop.pause();
    }
  }

  renderSettings(content:HTMLElement):void {
    content.replaceChildren();
    const panel=document.createElement('div');panel.className='sound-settings';
    for(const key of Object.keys(defaults) as Channel[]){
      const row=document.createElement('label');
      const name=document.createElement('span');name.textContent=labels[key];
      const value=document.createElement('output');
      const slider=document.createElement('input');
      slider.type='range';slider.min='0';slider.max='100';slider.value=String(Math.round(this.levels[key]*100));
      slider.setAttribute('aria-label',labels[key]);
      value.value=slider.value+'%';
      slider.oninput=()=>{
        this.levels[key]=Number(slider.value)/100;
        value.value=slider.value+'%';
        this.mix();
        try{localStorage.setItem(storageKey,JSON.stringify(this.levels));}catch{/* Optional persistence. */}
      };
      row.append(name,value,slider);panel.append(row);
    }
    content.append(panel);
  }

  play(effect:Effect):void {
    const ctx=this.context,volume=this.levels.master*this.levels.effects;
    if(!ctx||ctx.state!=='running'||!this.active||volume===0)return;
    const t=ctx.currentTime;
    const envelope=(start:number,duration:number,strength:number)=>{
      const gain=ctx.createGain();
      gain.gain.setValueAtTime(0.0001,start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002,strength*volume),start+0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
      gain.connect(ctx.destination);
      return gain;
    };
    const tone=(frequency:number,end:number,delay:number,duration:number,strength:number)=>{
      const at=t+delay,osc=ctx.createOscillator(),gain=envelope(at,duration,strength);
      osc.frequency.setValueAtTime(frequency,at);
      osc.frequency.exponentialRampToValueAtTime(end,at+duration);
      osc.connect(gain);osc.onended=()=>gain.disconnect();osc.start(at);osc.stop(at+duration);
    };
    const rustle=(frequency:number,duration:number,strength:number)=>{
      if(!this.noise){
        this.noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*0.4),ctx.sampleRate);
        const data=this.noise.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      }
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=envelope(t,duration,strength);
      source.buffer=this.noise;filter.type='bandpass';filter.frequency.value=frequency;
      source.connect(filter).connect(gain);source.onended=()=>gain.disconnect();source.start(t,0,duration);
    };
    switch(effect){
      case 'hoe': rustle(480,0.18,0.32);tone(126,53,0,0.13,0.22);break;
      case 'seed': tone(510,275,0,0.09,0.14);tone(680,410,0.045,0.08,0.1);break;
      case 'water': rustle(3150,0.23,0.13);tone(1500,890,0.015,0.09,0.09);tone(1210,620,0.079,0.10,0.08);tone(1740,960,0.143,0.07,0.064);break;
      case 'harvest': rustle(1400,0.12,0.13);tone(470,620,0,0.13,0.15);tone(720,870,0.075,0.16,0.12);break;
      case 'feed': rustle(1050,0.23,0.2);tone(270,160,0,0.10,0.12);tone(330,180,0.075,0.09,0.08);break;
      case 'animal': tone(590,570,0,0.15,0.14);tone(785,760,0.07,0.15,0.13);tone(975,940,0.14,0.2,0.1);break;
    }
  }

  destroy():void {
    this.setActive(false);
    if(this.context)void this.context.close().catch(()=>{});
  }
}
