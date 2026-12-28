"""Actual SOFTFarm wooden fashion crate, inventory and idempotent draw QA.
Only local mock.invalid Vite server; no production access."""
import base64,copy,json,os,time,re
from pathlib import Path
from urllib.parse import urlparse
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.sync_api import sync_playwright,expect
URL=os.environ['ADMIN_TEST_URL'];assert urlparse(URL).hostname in ('localhost','127.0.0.1')
ME='11111111-1111-4111-8111-111111111111';FRIEND='22222222-2222-4222-8222-222222222222'
user={'id':ME,'aud':'authenticated','role':'authenticated','email':'tester@accounts.softfarm.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':ME,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
# Read catalog IDs and rarity from checked-out source, so new item editions
# exercise the actual collection (not a stale 20-item fixture).
catalog=Path(__file__).resolve().parents[1]/'src/simulation/fashionEffects.ts'
groups={r:[] for r in ('common','rare','epic','legendary')}
for id,rarity in re.findall(r"'(farm-fashion-[^']+)'\s*:\s*\{[^}]*?rarity:\s*'(common|rare|epic|legendary)'",catalog.read_text(encoding='utf-8')):
 groups[rarity].append(id)
assert all(groups.values()),groups
ids=sum(groups.values(),[])
out=Path(os.environ['TEMP'])/'softfarm-fashion-crate-shots';out.mkdir(exist_ok=True)
def check(cond,label):
 assert cond,label
 print('PASS:',label,flush=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
 for mode,width,height in [('normal',1280,800),('odds',390,844),('mobile-crate',390,844),('mobile-animation',390,844),('landscape-animation',844,390),('full',1280,800),('low',1280,800),('server-low',1280,800),('server-full',1280,800),('lost',1280,800),('stale',1280,800),('guest',1280,800),('staff',1280,800),('unset',1280,800),('closed',1280,800),('quote-mismatch',1280,800),('admin',1280,800),('admin-unset',1280,800),('staff-closed',1280,800),('staff-unset',1280,800)]:
  if os.environ.get('GACHA_TEST_MODES') and mode not in os.environ['GACHA_TEST_MODES'].split(','):continue
  page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500 or height<500,reduced_motion='reduce' if mode=='odds' else 'no-preference')
  state={'version':1,'plotLayoutVersion':2,'plotRevision':1,'resetToken':'r1','gold':30 if mode=='low' else 500,'level':3,'exp':0,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'wing01':1,'santa-hat':1,'shop-coupon':1},'player':{'x':816 if mode=='normal' else 748,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
  if mode=='odds':state['harvestInventory'].update({id:1 for id in groups['common']+groups['epic']})
  if mode=='full':state['harvestInventory'].update({id:1 for id in ids})
  errors=[];calls=[];receipts={};saves=[];reqs=[]
  def handler(route):
   global state
   req=route.request;method=req.method;path=urlparse(req.url).path;reqs.append(path)
   headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
   if method=='OPTIONS':return route.fulfill(status=204,headers=headers)
   body=None;status=200
   if path=='/auth/v1/token':body=session
   elif path=='/auth/v1/user':body=user
   elif path=='/rest/v1/profiles':body=[{'id':FRIEND,'username':'friend'}] if 'in.' in req.url else {'id':ME,'username':'tester','is_admin':mode in ('admin','admin-unset')}
   elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(state)}
   elif path=='/rest/v1/rpc/save_game_farm':
    snap=json.loads(req.post_data)['state'];saves.append(copy.deepcopy(snap))
    assert snap.get('fashionCatalogVersion')==2 and set(snap.get('equippedFashion',{}))=={'head','back','other'}
    state=copy.deepcopy(snap)
   elif path=='/rest/v1/farm_upgrade_settings':body=[] if mode in ('unset','admin-unset','staff-unset') else [{'key':'fashion-gacha','price':100}]
   elif path=='/rest/v1/item_sale_settings':body=[{'item_id':'gear:fashion-gacha','enabled':mode not in ('closed','admin','admin-unset','staff-closed','staff-unset')}]
   elif path=='/rest/v1/rpc/admin_farm_dashboard':body={'total':0,'gold':0,'levelled':0,'days':[],'players':[]}
   elif path=='/rest/v1/rpc/farm_online_snapshot':body={'online':[],'events':[]}
   elif path=='/rest/v1/rpc/farm_draw_fashion':
    args=json.loads(req.post_data);calls.append(args)
    if mode in ('server-low','server-full','stale','quote-mismatch'):
     return route.fulfill(status=400,headers=headers,body=json.dumps({'message':{'server-low':'เงินไม่เพียงพอ','server-full':'สะสมแฟชั่นครบแล้ว','stale':'Admin update pending','quote-mismatch':'ราคาเปลี่ยนแปลง กรุณาเปิดใหม่'}[mode],'code':'P0001'}))
    rid=args['p_request_id']
    if rid not in receipts:
     assert args['p_revision']==state['adminRevision'] and args['p_reset_token']=='r1' and args['p_unit_price']==100
     x,y=state['player']['x'],state['player']['y'];dx=max(722-x,0,x-766);dy=max(257-y,0,y-284);assert dx*dx+dy*dy<=48*48
     assert state['gold']>=100
     item=next(id for id in ids if not state['harvestInventory'].get(id))
     state['gold']-=100;state['harvestInventory'][item]=1;state['adminRevision']+=1;state['saveSource']='fashion-gacha';receipts[rid]=item
    item=receipts[rid];rarity=next(r for r,i in groups.items() if item in i)
    if mode=='lost' or mode=='normal' and len(calls)==1:
     return route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Reply lost','code':'08006'}))
    body={'state':copy.deepcopy(state),'item':item,'rarity':rarity,'cost':100,'replayed':len(calls)>1}
   elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
   elif path=='/rest/v1/rpc/farm_is_staff':body=mode in ('staff','staff-closed','staff-unset')
   elif path=='/rest/v1/coop_rooms':body=[{'owner_id':FRIEND}] if 'in.' in req.url else None
   elif path=='/rest/v1/friend_requests':body=[] if 'pending' in req.url else [{'id':'33333333-3333-4333-8333-333333333333','sender_id':ME,'recipient_id':FRIEND,'status':'accepted'}]
   elif path=='/rest/v1/rpc/farm_staff_roster':body=[{'id':FRIEND,'name':'friend','online':True,'warpable':True,'coopWarpable':True}]
   elif path=='/rest/v1/rpc/farm_observe':body=[{'id':FRIEND,'name':'friend','online':True,'gold':100,'items':{},'seeds':{},'hoes':{}}]
   elif path=='/rest/v1/rpc/farm_staff_coop_target':body={'map':FRIEND,'name':'friend','x':748,'y':304}
   elif path=='/rest/v1/rpc/farm_staff_walk':
    args=json.loads(req.post_data or '{}');body={'id':FRIEND,'name':'friend','map':FRIEND,'x':748,'y':304,'revision':'r1','state':None if args.get('p_revision')=='r1' else {'plots':[],'houseLevel':1},'peers':[]}
   elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
   elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
   elif path.startswith('/rest/v1/rpc/'):body=None
   elif path.startswith('/rest/v1/'):body=[]
   route.fulfill(status=status,headers=headers,body=json.dumps(body))
  page.route('https://mock.invalid/**',handler)
  def ws(sock):
   def incoming(raw):
    if not isinstance(raw,str):return
    d=json.loads(raw)
    if not isinstance(d,list):return
    join,ref,topic,event,payload=d
    if event=='phx_join':
     changes=payload.get('config',{}).get('postgres_changes',[])
     sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
     if topic.startswith('realtime:coop-'):sock.send(json.dumps([join,None,topic,'presence_state',{}]))
    elif event in ('heartbeat','phx_leave','presence','broadcast'):sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
   sock.on_message(incoming)
  page.route_web_socket('wss://mock.invalid/**',ws);page.on('pageerror',lambda e:errors.append(str(e)))
  def expose_scene(route):
   response=route.fetch()
   route.fulfill(response=response,body=response.text()+"\nwindow.testCrateScene=()=>game?.scene.getScene('farm');Object.defineProperty(window,'crateTestScene',{get:window.testCrateScene});")
  page.route('**/src/startGame.ts*',expose_scene)
  page.goto(URL)
  page.locator('#gate-username').fill('tester');page.locator('#gate-password').fill('fakepass123');page.locator('#login-submit').click()
  if mode in ('admin','admin-unset'):
   page.locator('body.dashboard-ready').wait_for(state='attached',timeout=30000);page.wait_for_timeout(1600);page.locator('#admin-play-test').click()
  page.locator('body.game-ready').wait_for(state='attached',timeout=30000);page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000);page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
  page.wait_for_function("window.crateTestScene?.fashionCrate",timeout=15000)
  page.wait_for_timeout(900)
  if mode in ('normal','odds','mobile-crate'):
   read_crate=lambda:page.evaluate('''()=>{const c=crateTestScene.fashionCrate;return {lift:c.list[2].y,glow:c.list[1].alpha,size:c.list[1].scaleY,count:c.length,lengths:c.list.slice(0,3).map(g=>g.commandBuffer.length)}}''')
   samples=[]
   shots=Path(os.environ['TEMP'])/'softfarm-world-crate';shots.mkdir(exist_ok=True)
   for i in range(6):
    samples.append(read_crate())
    if i in (0,2,4):
     page.screenshot(path=str(shots/f'{mode}-{i}.png'))
    page.wait_for_timeout(450)
   check(all(s['count']==4 and s['lengths']==samples[0]['lengths'] for s in samples),'static graphics command buffers, only transforms animate')
   if mode=='odds':
    check(all(s==samples[0] for s in samples),'reduced motion static ajar lid and quiet glow')
   else:
    check(max(s['lift'] for s in samples)-min(s['lift'] for s in samples)>2,'subtle crate lid movement')
    check(all(abs(s['glow']-(.2+.5*(-s['lift']-2)/4))<.001 for s in samples),'opening and light strength synced exactly')
    check(all(abs(s['size']-(.55+.45*(-s['lift']-2)/4))<.001 for s in samples),'opening and light size synced exactly')

  def crate_click():
   point=page.evaluate("""()=>{const s=crateTestScene,c=s.cameras.main;return {x:(744-c.worldView.x)*c.zoom,y:(270-c.worldView.y)*c.zoom}}""")
   (page.touchscreen.tap if width<500 or height<500 else page.mouse.click)(point['x'],point['y'])
  click_farm_menu(page,'inventory')
  expect(page.locator('[data-wing-toggle=wing01]')).to_have_attribute('data-rarity','rare')
  check(page.locator('.inventory-card').filter(has_text='Santa hat').get_attribute('data-rarity')=='rare','legacy Santa hat shown Rare')
  check(page.locator('.inventory-card').filter(has_text='คูปองส่วนลด').count()==0 or page.locator('.inventory-card.fashion-item').filter(has_text='คูปอง').count()==0,'ordinary coupon not fashion rarity')
  page.screenshot(path=str(out/f'inventory-{mode}.png'))
  check(page.locator('[data-fashion-gacha]').count()==0,'inventory has no crate purchase entry')
  page.locator('#shop-close').click()
  if mode=='normal':
   check(not page.evaluate("crateTestScene.nearFashionCrate()"),'spawn is outside matched 48px approach distance')
   crate_click();expect(page.locator('#shop-panel')).to_be_hidden()
   check(page.evaluate("crateTestScene.farm.message.includes('เดินเข้าใกล้')"),'far click rejected with approach hint')
   page.wait_for_timeout(300);page.keyboard.down('a');page.wait_for_timeout(1000);page.keyboard.up('a');page.wait_for_timeout(300)
   if not page.evaluate('crateTestScene.nearFashionCrate()'):
    print('walk position',page.evaluate('crateTestScene.position'),flush=True);page.keyboard.down('ArrowLeft');page.wait_for_function('crateTestScene.nearFashionCrate()',timeout=5000);page.keyboard.up('ArrowLeft')
   check(page.evaluate("crateTestScene.nearFashionCrate()"),'actual movement brings player within crate reach')
  if mode=='guest':
   click_farm_menu(page,'account');page.locator('.account-tabs button[data-tab=friends]').click();page.locator('#friend-list [data-action=visit-friend]').click();page.locator('#coop-location').wait_for(state='visible')
  if mode=='staff':
   click_farm_menu(page,'staff');page.locator('[data-staff-player="'+FRIEND+'"]').click();page.get_by_role('button',name='เข้าร่วม Co-op',exact=True).click();page.locator('#coop-location').wait_for(state='visible')
  page.wait_for_timeout(250)
  page.screenshot(path=str(out/f'world-{mode}.png'))
  before=len([x for x in reqs if x.endswith('/farms') or x.endswith('/farm_draw_fashion')])
  crate_click()
  expect(page.locator('#shop-panel[data-mode=gacha]')).to_be_visible()
  expect(page.locator('[data-gacha-id]')).to_have_count(len(ids))
  check(page.locator('[data-gacha-id] svg').count()==len(ids),f'all {len(ids)} real art previews present')
  check(len([x for x in reqs if x.endswith('/farms') or x.endswith('/farm_draw_fashion')])==before,'opening crate catalog does not query or draw')
  draw=page.locator('[data-gacha-draw]')
  page.screenshot(path=str(out/f'catalog-{mode}.png'))
  if mode in ('guest','staff'):
   expect(draw).to_be_disabled();check(not calls,'nearby guest/staff may inspect but cannot draw')
  elif mode in ('full','low','unset','closed','admin-unset','staff-unset'):
   expect(draw).to_be_disabled();check(not calls,'complete/low gold/unset/closed disables draw locally')
   if mode in ('unset','admin-unset','staff-unset'):expect(draw).to_have_text('ยังไม่เปิดให้สุ่ม')
   if mode=='closed':expect(draw).to_have_text('ปิดให้สุ่มชั่วคราว')
  elif mode in ('admin','staff-closed'):
   expect(draw).to_be_enabled(timeout=10000);expect(page.locator('.gacha-confirm')).to_contain_text('โหมดทดสอบผู้ดูแล');draw.click();expect(page.locator('.gacha-reveal')).to_be_visible(timeout=10000);check(len(calls)==1 and state['gold']==400,'actual admin dashboard test entry can draw while closed with configured price')
  elif mode=='odds':
   expect(page.locator('[data-tier-odds=common] b')).to_have_text('0%')
   expect(page.locator('[data-tier-odds=rare] b')).to_have_text('93.33%')
   expect(page.locator('[data-tier-odds=legendary] b')).to_have_text('6.67%')
   draw.click();expect(page.locator('.gacha-reveal')).to_be_visible(timeout=10000)
   check(page.locator('.gacha-mystery').count()==0,'reduced motion directly reveals server result')
  elif mode in ('mobile-animation','landscape-animation','mobile-crate'):
   draw.click();expect(page.locator('.gacha-mystery')).to_be_visible(timeout=10000)
   popup=page.locator('dialog.fashion-reveal-dialog')
   check(popup.evaluate('(el)=>el.matches(":modal")'),'top-layer popup')
   bounds=popup.bounding_box()
   check(abs(bounds['x']+bounds['width']/2-width/2)<3 and abs(bounds['y']+bounds['height']/2-height/2)<3,'centered in actual viewport')
   check(bounds['height']<=height-10 and bounds['width']<=width-10,'popup fits viewport')
   expect(page.locator('[data-gacha-id=farm-fashion-straw-hat]')).to_have_attribute('data-owned','false')
   check(page.locator('.gacha-reveal-art').count()==0,'reward art not rendered during anticipation')
   page.wait_for_timeout(1700);page.screenshot(path=str(out/f'{mode}-rarity-flash.png'))
   expect(page.locator('.gacha-reveal')).to_be_visible(timeout=5000)
   expect(page.locator('[data-gacha-id=farm-fashion-straw-hat]')).to_have_attribute('data-owned','true')
   page.screenshot(path=str(out/f'{mode}-reveal.png'))
   page.locator('[data-gacha-dismiss]').click();expect(popup).to_have_count(0)
   expect(page.locator('#shop-panel')).to_be_visible();page.locator('#shop-close').click();crate_click()
   page.locator('[data-gacha-latest]').click();expect(page.locator('.gacha-reveal')).to_be_visible()
   check(len(calls)==1 and state['gold']==400,'dismiss/reopen reveals latest without draw')
   page.keyboard.press('Escape');expect(popup).to_have_count(0);expect(page.locator('#shop-panel')).to_be_visible()
  elif mode=='normal':
   draw.click()
   expect(page.locator('.gacha-mystery .fashion-crate.opening')).to_be_visible(timeout=10000)
   expect(draw).to_be_disabled()
   expect(page.locator('[data-gacha-id=farm-fashion-straw-hat]')).to_have_attribute('data-owned','false')
   check(page.locator('dialog.fashion-reveal-dialog').evaluate('(el)=>el.matches(":modal")'),'true top-layer modal')
   page.screenshot(path=str(out/'crate-opening.png'))
   page.locator('[data-gacha-skip]').click()
   expect(page.locator('.gacha-reveal')).to_be_visible(timeout=10000)
   expect(page.locator('[data-gacha-id=farm-fashion-straw-hat]')).to_have_attribute('data-owned','true')
   check(len(calls)==2 and calls[0]==calls[1] and len(receipts)==1 and state['gold']==400,'lost reply retried exact UUID, charged only once')
   page.screenshot(path=str(out/'crate-reveal.png'))
   page.locator('[data-gacha-inventory]').click()
   item=page.locator('[data-wing-toggle=farm-fashion-straw-hat]');expect(item).to_have_attribute('data-rarity','common');item.click();expect(item).to_have_attribute('aria-pressed','true')
   page.wait_for_timeout(1500)
   check(state.get('equippedFashion',{}).get('head')=='farm-fashion-straw-hat' and state['harvestInventory']['farm-fashion-straw-hat']==1,'equip and authoritative ownership preserved in save')
   page.locator('#shop-close').click();crate_click();page.locator('[data-gacha-latest]').click();expect(page.locator('.gacha-reveal')).to_be_visible()
   check(len(calls)==2,'reopen preserves displayed reward without another draw')
   page.screenshot(path=str(out/'reopen.png'))
  elif mode in ('server-low','server-full','quote-mismatch'):
   draw.click();expect(page.locator('.gacha-feedback.error')).to_be_visible(timeout=10000)
   check(len(calls)==1 and state['gold']==500 and not receipts,'definitive failed draw never retries or changes gold')
  elif mode in ('lost','stale'):
   draw.click();expect(page.locator('#farm-load-status')).to_be_visible(timeout=15000)
   check(len(calls)== (2 if mode=='lost' else 1),'ambiguous/stale result blocks until reload with exact retry bound')
  check(not errors,mode+' no JS errors '+str(errors));page.close()
 browser.close()
