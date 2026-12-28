"""Local mock-only farm owner signs: actual Phaser scene, own/Co-op/staff nonfriend join.
No extra production data or network. Run against mock Vite server."""
import base64,json,os,time
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlparse
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.sync_api import sync_playwright,expect
url=os.environ['ADMIN_TEST_URL'];assert urlparse(url).hostname in ('localhost','127.0.0.1')
me='11111111-1111-4111-8111-111111111111';friend='22222222-2222-4222-8222-222222222222';owner='33333333-3333-4333-8333-333333333333'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'testowner@accounts.softfarm.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
state={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1}
out=Path(os.environ.get('SIGN_SHOTS',os.environ['TEMP']))/'softfarm-house-sign';out.mkdir(exist_ok=True)
def check(val,label):
 assert val,label
 print('PASS:',label,flush=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
 for mode in ['home','guest','staff']:
  page=browser.new_page(viewport={'width':1280,'height':800});errors=[];reqs=[]
  def handler(route):
   req=route.request;method=req.method;path=urlparse(req.url).path;reqs.append(path)
   headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
   if method=='OPTIONS':return route.fulfill(status=204,headers=headers)
   body=None
   if path=='/auth/v1/token':body=session
   elif path=='/auth/v1/user':body=user
   elif path=='/rest/v1/profiles':body=[{'id':friend,'username':'friend'}] if 'in.' in req.url else {'id':me,'username':'testowner','is_admin':False}
   elif path=='/rest/v1/farms':body={'snapshot':state}
   elif path=='/rest/v1/coop_rooms':body=[{'owner_id':friend}] if 'in.' in req.url else None
   elif path=='/rest/v1/friend_requests':body=[] if 'pending' in req.url else [{'id':'44444444-4444-4444-8444-444444444444','sender_id':me,'recipient_id':friend,'status':'accepted'}]
   elif path=='/rest/v1/rpc/coop_join':body=state
   elif path=='/rest/v1/rpc/farm_is_staff':body=mode=='staff'
   elif path=='/rest/v1/rpc/farm_staff_roster':body=[{'id':friend,'name':'visiting_player','online':True,'warpable':True,'coopWarpable':True},{'id':owner,'name':'เจ้าของฟาร์ม','online':False,'warpable':False}]
   elif path=='/rest/v1/rpc/farm_staff_coop_target':body={'map':owner,'name':'เจ้าของฟาร์ม','x':816,'y':304}
   elif path=='/rest/v1/rpc/farm_observe':body=[{'id':friend,'name':'visiting_player','online':True,'gold':100,'items':{},'seeds':{},'hoes':{}}]
   elif path=='/rest/v1/rpc/farm_staff_walk':
    args=json.loads(req.post_data or '{}');body={'id':friend,'name':'visiting_player','map':owner,'x':816,'y':304,'revision':'r1','state':None if args.get('p_revision')=='r1' else {'plots':[],'houseLevel':1},'peers':[{'id':friend,'name':'visiting_player','x':816,'y':304}]}
   elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
   elif path=='/rest/v1/rpc/coop_growth_percent':body=20
   elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
   elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
   elif path.startswith('/rest/v1/rpc/'):body=None
   elif path.startswith('/rest/v1/'):body=[]
   route.fulfill(status=200,headers=headers,body=json.dumps(body))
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
  page.route_web_socket('wss://mock.invalid/**',ws)
  page.on('pageerror',lambda e:errors.append(str(e)))
  seconds=int(time.time());noon=seconds-seconds%1440+720
  while noon%3600 not in (2160,2880):noon-=1440
  page.clock.set_fixed_time(datetime.fromtimestamp(noon,tz=timezone.utc))
  # Expose the actual Vite-loaded scene without importing a second module instance.
  def expose_scene(route):
   response=route.fetch()
   route.fulfill(response=response,body=response.text()+"\nObject.defineProperty(window,'signTestScene',{get:()=>game?.scene.getScene('farm')});")
  page.route('**/src/startGame.ts*',expose_scene)
  page.goto(url)
  page.locator('#gate-username').fill('testowner');page.locator('#gate-password').fill('fakepass123');page.locator('#login-submit').click()
  page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
  page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
  page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
  page.wait_for_function("window.signTestScene?.houseSignText?.text==='testowner'",timeout=15000)
  page.wait_for_timeout(1000)
  check(page.evaluate("signTestScene.houseSignText.text")=='testowner','own sign appears on boot without opening account')
  before=reqs.count('/rest/v1/profiles');page.wait_for_timeout(1200)
  check(reqs.count('/rest/v1/profiles')==before,'no new profile polling to keep sign visible')
  check(page.evaluate("""()=>{const s=signTestScene;return s.houseSign.x===886&&s.houseSign.y===282&&s.houseSignText.width<=84&&!s.blockers.some(b=>b.x===886&&b.y===282)}"""),'front lawn sign has no collider')
  check(page.evaluate("""()=>{const s=signTestScene,before=s.ownFarmUsername;s.ownFarmUsername='ชื่อยาวมาก🌱เจ้าของฟาร์มตัวอย่าง123456789';s.refreshHouseSign();const fit=s.houseSignText.width<=84&&s.houseSignText.text.endsWith('…');s.ownFarmUsername=before;s.refreshHouseSign();return fit}"""),'long Unicode username safely truncated to plaque width')
  page.screenshot(path=str(out/f'own-{mode}.png'))
  if mode=='guest':
   click_farm_menu(page,'account')
   page.locator('.account-tabs button[data-tab=friends]').click()
   page.locator('#friend-list [data-action=visit-friend]').click()
   page.locator('#coop-location').wait_for(state='visible')
   page.wait_for_function("signTestScene.houseSignText.text==='friend'")
   check(page.evaluate('signTestScene.houseSignText.text')=='friend','Co-op shows host username, not guest')
   page.screenshot(path=str(out/'guest.png'))
   page.locator('#coop-location button').click()
   page.wait_for_function("signTestScene.houseSignText.text==='testowner'")
   check(True,'leave Co-op restores own sign')
  if mode=='staff':
   click_farm_menu(page,'staff')
   page.locator('[data-staff-player="'+friend+'"]').click()
   page.get_by_role('button',name='เข้าร่วม Co-op',exact=True).click()
   page.locator('#coop-location').wait_for(state='visible',timeout=15000)
   page.wait_for_function("signTestScene.houseSignText.text==='เจ้าของฟาร์ม'")
   check(True,'staff visiting guest target shows actual remote map owner Thai name from existing roster')
   page.screenshot(path=str(out/'staff.png'))
   page.locator('#coop-location button').click()
   page.locator('#coop-location').wait_for(state='hidden',timeout=15000)
   page.wait_for_function("signTestScene.houseSignText.text==='testowner'")
   check(True,'staff return restores own sign')
  check(not errors,'no browser errors '+str(errors))
  page.close()
 browser.close()
