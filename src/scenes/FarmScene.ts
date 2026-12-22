import Phaser from 'phaser';
import { tileToWorld } from '../world/isometric';
import { move, type Rect } from '../simulation/movement';
import { FarmingState, type Tool } from '../simulation/farming';
import { worldToTile } from '../world/isometric';
import { FarmManagement } from '../simulation/management';
import { FarmRepository, type FarmSnapshot } from '../services/farmRepository';
import { supabase } from '../services/supabase';

export class FarmScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Container;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private blockers: Rect[] = [];
  private position = { x: 0, y: 0 };
  private direction = 'south';
  private farm = new FarmingState();
  private plotViews = new Map<string, Phaser.GameObjects.Container>();
  private farmHud!: HTMLElement;
  private management = new FarmManagement();
  private repository = new FarmRepository();
  private authStatus!: HTMLElement;
  constructor() { super('farm'); }

  create(): void {
    this.cameras.main.setBackgroundColor('#8dbd78');
    this.drawGround(); this.drawDecor(); this.drawHouse(); this.createPlayer();
    this.farmHud = document.querySelector('#farm-hud')!;
    this.authStatus=document.querySelector('#auth-status')!;
    this.bindAuthUi();
    this.refreshHud();
    this.input.keyboard!.on('keydown-SPACE', () => this.useTool());
    this.input.keyboard!.on('keydown-ONE', () => this.selectTool('hoe'));
    this.input.keyboard!.on('keydown-TWO', () => this.selectTool('seed'));
    this.input.keyboard!.on('keydown-THREE', () => this.selectTool('water'));
    this.input.keyboard!.on('keydown-FOUR', () => this.selectTool('harvest'));
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => { if (pointer.rightButtonDown()) this.advanceCrop(); else this.useTool(pointer); });
    this.keys = this.input.keyboard!.addKeys({ up: 'W', down: 'S', left: 'A', right: 'D', up2: 'UP', down2: 'DOWN', left2: 'LEFT', right2: 'RIGHT' }) as Record<string, Phaser.Input.Keyboard.Key>;
    this.cameras.main.startFollow(this.player, true, .08, .08);
    this.cameras.main.setBounds(-500, -350, 1000, 700); this.cameras.main.setZoom(2);
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom - dy * .001, 1.2, 3)));
  }

  private bindAuthUi():void {
    const username=document.querySelector<HTMLInputElement>('#auth-username')!,password=document.querySelector<HTMLInputElement>('#auth-password')!;
    const run=async(action:()=>Promise<void>)=>{this.authStatus.textContent='กำลังทำรายการ…';try{await action();}catch(error){this.authStatus.textContent=error instanceof Error?error.message:'เกิดข้อผิดพลาด';}};
    document.querySelector('#auth-login')!.addEventListener('click',()=>void run(async()=>{await this.repository.signIn(username.value,password.value);this.authStatus.textContent=`เข้าสู่ระบบแล้ว: ${username.value}`;}));
    document.querySelector('#auth-signup')!.addEventListener('click',()=>void run(async()=>{await this.repository.signUp(username.value,password.value);this.authStatus.textContent='สมัคร username แล้ว · หาก Auth บังคับยืนยันอีเมล บัญชีจะรอการตั้งค่าเพิ่มเติม';}));
    document.querySelector('#auth-logout')!.addEventListener('click',()=>void run(async()=>{await this.repository.signOut();this.authStatus.textContent='ออกจากระบบแล้ว';}));
    document.querySelector('#auth-save')!.addEventListener('click',()=>void run(async()=>{await this.repository.save(this.snapshot());this.authStatus.textContent='บันทึกฟาร์มบน Supabase แล้ว';}));
    document.querySelector('#auth-load')!.addEventListener('click',()=>void run(async()=>{const snapshot=await this.repository.load();if(!snapshot){this.authStatus.textContent='ยังไม่มีข้อมูลฟาร์มบนบัญชีนี้';return;}this.restore(snapshot);this.authStatus.textContent='โหลดฟาร์มจาก Supabase แล้ว';}));
    document.querySelector('#friend-request')!.addEventListener('click',()=>void run(async()=>{const input=document.querySelector<HTMLInputElement>('#friend-username')!;await this.repository.requestFriend(input.value);this.authStatus.textContent='ส่งคำขอเป็นเพื่อนแล้ว';}));
    document.querySelector('#friend-refresh')!.addEventListener('click',()=>void run(async()=>{await this.refreshFriends();}));
    if(!supabase){this.authStatus.textContent='ยังไม่ได้ตั้งค่า Supabase';return;}
    void supabase.auth.getSession().then(({data})=>{this.authStatus.textContent=data.session?'เข้าสู่ระบบแล้ว':'เข้าสู่ระบบเพื่อใช้ Cloud Save';});
    supabase.auth.onAuthStateChange((_event,session)=>{this.authStatus.textContent=session?'เข้าสู่ระบบแล้ว':'เข้าสู่ระบบเพื่อใช้ Cloud Save';});
  }
  private async refreshFriends():Promise<void>{
    const list=document.querySelector<HTMLElement>('#friend-list')!,requests=await this.repository.pendingRequests(),friends=await this.repository.friends();list.replaceChildren();
    for(const request of requests){const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');label.textContent=`คำขอจาก ${request.username} `;button.textContent='รับ';button.onclick=()=>void this.repository.acceptFriend(request.id).then(()=>this.refreshFriends()).catch(error=>{this.authStatus.textContent=error instanceof Error?error.message:'เกิดข้อผิดพลาด';});row.append(label,button);list.append(row);}
    for(const friend of friends){const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');label.textContent=`${friend.username} `;button.textContent='เยี่ยมชม';button.onclick=()=>void this.repository.visitFarm(friend.id).then(snapshot=>{this.authStatus.textContent=snapshot?`${friend.username}: Lv.${snapshot.level}, ${snapshot.plots.length} แปลง`:'เพื่อนยังไม่มีฟาร์มบันทึก';}).catch(error=>{this.authStatus.textContent=error instanceof Error?error.message:'เกิดข้อผิดพลาด';});row.append(label,button);list.append(row);}
    if(!requests.length&&!friends.length)list.textContent='ยังไม่มีคำขอหรือเพื่อน';
  }
  private snapshot():FarmSnapshot {return {version:1,gold:this.management.gold,level:this.management.level,exp:this.management.exp,seeds:this.farm.inventory.seeds,turnips:this.farm.inventory.turnips,player:{...this.position},animals:this.management.animals.map(a=>({...a})),queue:this.management.queue.map(o=>({...o})),plots:[...this.farm.plots.values()].map(plot=>({...plot}))};}
  private restore(snapshot:FarmSnapshot):void {
    if(snapshot.version!==1||!Number.isFinite(snapshot.gold)||!Number.isInteger(snapshot.seeds)||!Number.isInteger(snapshot.turnips)||!Array.isArray(snapshot.plots)||!snapshot.player||!Array.isArray(snapshot.animals)||!Array.isArray(snapshot.queue))throw new Error('Farm save data is invalid.');
    this.management.gold=Math.max(0,snapshot.gold);this.management.level=Math.max(1,snapshot.level);this.management.exp=Math.max(0,snapshot.exp);this.management.animals.splice(0,this.management.animals.length,...snapshot.animals.filter(a=>['chicken','cow'].includes(a.kind)&&Number.isFinite(a.id)));this.management.queue.splice(0,this.management.queue.length,...snapshot.queue.filter(o=>o.item==='bread'&&Number.isFinite(o.startedAt)&&Number.isFinite(o.durationMs)));this.farm.inventory.seeds=Math.max(0,snapshot.seeds);this.farm.inventory.turnips=Math.max(0,snapshot.turnips);this.farm.plots.clear();this.position={x:snapshot.player.x,y:snapshot.player.y};this.player.setPosition(this.position.x,this.position.y);
    for(const plot of snapshot.plots){if(!Number.isInteger(plot.col)||!Number.isInteger(plot.row)||typeof plot.tilled!=='boolean')continue;this.farm.plots.set(`${plot.col},${plot.row}`,{...plot});this.drawPlot(plot.col,plot.row);}this.refreshHud();
  }

  private selectTool(tool: Tool): void { this.farm.activeTool = tool; this.refreshHud(); }
  private refreshHud(): void {
    this.farmHud.innerHTML = `<div class="tools">${(['hoe','seed','water','harvest'] as Tool[]).map((tool,i)=>`<button class="tool ${this.farm.activeTool===tool?'active':''}" data-tool="${tool}"><span>${['⛏️','🌱','💧','🧺'][i]}</span><small>${['จอบ','เมล็ด','บัวรดน้ำ','เก็บเกี่ยว'][i]} · ${i+1}</small></button>`).join('')}</div><div class="manage"><button data-action="chicken">🐔 ซื้อไก่ · 100</button><button data-action="cow">🐮 ซื้อวัว · 180</button><button data-action="feed">🌾 ให้อาหาร</button><button data-action="collect">🥚 เก็บผลผลิต</button><button data-action="bread">🍞 ทำขนมปัง</button><button data-action="sell">🪙 ขายผลผลิต</button></div><div class="farm-info"><span>${this.management.message==='ซื้อสัตว์หรือเริ่มผลิตขนมปัง'?this.farm.message:this.management.message}</span><b>Lv.${this.management.level} · 🪙 ${this.management.gold} · 🌱 ${this.farm.inventory.seeds} · 🥬 ${this.farm.inventory.turnips}</b></div>`;
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(button=>button.onclick=()=>this.selectTool(button.dataset.tool as Tool));
    this.farmHud.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button=>button.onclick=()=>{const inv=this.farm.inventory;switch(button.dataset.action){case'chicken':this.management.buyAnimal('chicken',inv,Date.now());break;case'cow':this.management.buyAnimal('cow',inv,Date.now());break;case'feed':this.management.feed(inv);break;case'collect':this.management.collect(Date.now(),inv);break;case'bread':this.management.startBread(inv);break;case'sell':this.management.sellTurnips(inv);break;}this.refreshHud();});
  }
  private useTool(pointer?: Phaser.Input.Pointer): void {
    const at = pointer ? this.cameras.main.getWorldPoint(pointer.x,pointer.y) : this.position;
    const tile = worldToTile(at.x,at.y); this.farm.use(tile.x,tile.y,Date.now()); this.drawPlot(tile.x,tile.y); this.refreshHud();
  }
  private advanceCrop(): void {
    const tile=worldToTile(this.position.x,this.position.y),plot=this.farm.get(tile.x,tile.y);
    if(plot?.plantedAt!==null&&plot?.plantedAt!==undefined){plot.plantedAt-=90_000;this.drawPlot(tile.x,tile.y);this.farm.message='เวลาทดลองเดินหน้าแล้ว';this.refreshHud();}
  }
  private drawPlot(col:number,row:number):void {
    const key=`${col},${row}`,plot=this.farm.get(col,row);if(!plot)return;
    this.plotViews.get(key)?.destroy();const p=tileToWorld(col,row),container=this.add.container(p.x,p.y+12).setDepth(p.y+200);
    container.add(this.add.ellipse(0,0,42,21,0x684b39).setStrokeStyle(2,0x956744));
    if(plot.plantedAt!==null){const stage=this.farm.stage(plot,Date.now()),height=stage==='ready'?21:stage==='growing'?14:stage==='sprout'?9:4;container.add(this.add.rectangle(0,-height/2,5,height,0x53834b));container.add(this.add.circle(-4,-height,5,stage==='ready'?0xe7d77e:0x67a553));if(stage==='ready')container.add(this.add.circle(4,-height,5,0xe7d77e));}
    this.plotViews.set(key,container);
  }
  private syncPlots():void{for(const plot of this.farm.plots.values())this.drawPlot(plot.col,plot.row);}

  private drawGround(): void {
    const g = this.add.graphics();
    for (let row = 0; row < 20; row++) for (let col = 0; col < 20; col++) {
      const p = tileToWorld(col, row), tint = (row * 17 + col * 31) % 9;
      const path=(row===13&&col>2&&col<18)||(col===5&&row>6&&row<16);
      g.fillStyle(path?(tint%2?0xb98a54:0xc69a60):tint < 2 ? 0x9acb7e : tint < 5 ? 0x91c477 : 0x87bc6e, 1);
      g.fillPoints([{ x: p.x, y: p.y }, { x: p.x + 32, y: p.y + 16 }, { x: p.x, y: p.y + 32 }, { x: p.x - 32, y: p.y + 16 }], true);
      g.lineStyle(1, path?0x9e7147:0x76a962,.75);g.beginPath();g.moveTo(p.x-32,p.y+16);g.lineTo(p.x,p.y+32);g.lineTo(p.x+32,p.y+16);g.strokePath();
      if(!path){const seed=(row*43+col*71)%997;for(let bit=0;bit<4;bit++){const ox=((seed*(bit+3)*13)%45)-22,oy=((seed+bit*19)%13)+8;g.fillStyle(bit%2?0x6eaa61:0xb1d77b,.9);g.fillRect(p.x+ox,p.y+oy,2,2);}if(tint===1){g.fillStyle(0xf7e7a0);g.fillRect(p.x-8,p.y+14,3,3);g.fillStyle(0xf4f0df);g.fillRect(p.x-5,p.y+12,2,2);}}
    }
    // Stepping stones and a small pixel-edged pond make the farm read as a lived-in place.
    for(let i=0;i<8;i++){const x=94+i*7,y=92+i*4;g.fillStyle(0x000000,.16);g.fillRect(x+2,y+3,10,6);g.fillStyle(i%2?0xd8c28b:0xe6d5a5);g.fillRect(x,y,10,5);g.fillStyle(0xf5e7bd);g.fillRect(x+1,y,5,1);}
    g.fillStyle(0x6c984e);g.fillRect(186,129,82,56);g.fillStyle(0xd6b66d);g.fillRect(190,133,74,48);g.fillStyle(0x4b9db1);g.fillRect(195,137,64,39);g.fillStyle(0x70c4c7);g.fillRect(200,141,19,8);g.fillRect(229,158,20,7);g.fillStyle(0x367f91);g.fillRect(223,137,2,39);g.fillRect(195,154,64,2);
  }

  private drawDecor(): void {
    const trees = [[-170,-72],[-220,-18],[185,-95],[230,-20],[-255,90],[270,75],[185,155],[-165,190]];
    for (const [x,y] of trees) { this.tree(x!, y!); this.blockers.push({ x: x! - 8, y: y! + 9, width: 16, height: 15 }); }
    for (let i=0;i<9;i++) { const x=-120+i*29, y=105+(i%2)*7; this.add.ellipse(x,y+8,24,9,0x000000,.13); this.add.rectangle(x,y,7,21,0xc78d53).setStrokeStyle(1,0x986342); this.add.circle(x,y-7,10,0xe1a45b); this.add.circle(x-7,y-9,6,0xf0bf70); }
  }
  private tree(x: number,y: number): void {
    this.add.ellipse(x,y+20,46,15,0x31543c,.28); this.add.rectangle(x,y+9,14,28,0x96623f).setStrokeStyle(2,0x684936);this.add.rectangle(x-3,y+5,4,22,0xb77b49);
    this.add.circle(x,y-12,25,0x356b43).setStrokeStyle(2,0x28523a); this.add.circle(x-14,y-8,16,0x4e8b53); this.add.circle(x+13,y-17,17,0x579456); this.add.circle(x-5,y-24,14,0x72ac61);this.add.circle(x-12,y-15,4,0x92c86a);this.add.circle(x+9,y-22,4,0x9bd073);
  }
  private drawHouse(): void {
    const x=0,y=-87; this.add.ellipse(x,y+42,112,27,0x31543c,.2);
    this.add.rectangle(x,y+14,86,52,0xe8d09a).setStrokeStyle(2,0x806343); this.add.rectangle(x,y-17,96,24,0xb95f4a).setStrokeStyle(2,0x86453c);
    this.add.triangle(x,y-37,x-49,y-4,x+49,y-4,x,y-37,0xc56b50).setStrokeStyle(2,0x86453c);
    this.add.rectangle(x+17,y+23,15,33,0x825744).setStrokeStyle(2,0x633f32); this.add.rectangle(x-21,y+10,18,15,0x91c9d0).setStrokeStyle(2,0x806343);
    this.blockers.push({x:x-34,y:y+20,width:68,height:25});
  }
  private createPlayer(): void {
    this.player=this.add.container(0,70); const shadow=this.add.ellipse(0,15,20,9,0x29442e,.3), legs=this.add.rectangle(0,8,12,15,0x514e68), body=this.add.rectangle(0,-5,19,20,0xe47c54).setStrokeStyle(2,0x8f5343), head=this.add.circle(0,-20,12,0xf1c49a).setStrokeStyle(2,0xb17c66), hat=this.add.rectangle(0,-30,22,7,0x6a965a).setStrokeStyle(1,0x436844); this.player.add([shadow,legs,body,head,hat]); this.position={x:0,y:70};
  }
  update(_time: number, delta: number): void {
    if(this.management.collectBread(Date.now()))this.refreshHud();
    const input={x:Number(this.keys.right.isDown||this.keys.right2.isDown)-Number(this.keys.left.isDown||this.keys.left2.isDown),y:Number(this.keys.down.isDown||this.keys.down2.isDown)-Number(this.keys.up.isDown||this.keys.up2.isDown)};
    this.position=move(this.position,input,105,Math.min(delta,40)/1000,this.blockers); this.player.setPosition(this.position.x,this.position.y);
    if(input.x||input.y){this.direction=input.x<0?'west':input.x>0?'east':input.y<0?'north':'south';this.player.setScale(1,.98+Math.sin(_time*.012)*.02);} else this.player.setScale(1,1);
    this.player.setDepth(this.position.y+200);
  }
}
