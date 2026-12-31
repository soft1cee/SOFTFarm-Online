"""Local actual Phaser/browser smoke test; all Supabase requests mocked.

The only development response substitution is a synthetic owner fingerprint,
so no real account ID, session or credentials are used. Production retains the
verified account fingerprint.
"""
import base64,hashlib,json,os,time,copy
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from farm_menu_test import click_farm_menu

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4277/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
out=Path(os.environ['THANG_SHOTS']);out.mkdir(parents=True,exist_ok=True)
OWNER='11111111-1111-4111-8111-111111111111'
OTHER='22222222-2222-4222-8222-222222222222'
FRIEND='33333333-3333-4333-8333-333333333333'
PROD_FP='340bc5ac59c9005c2e65d4bc93f8b3ac5954e39de6c875937653246515c5fa3a'
TEST_FP=hashlib.sha256(OWNER.encode()).hexdigest()
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
def check(x,label):
 assert x,label
 print('PASS: '+label,flush=True)
def run(browser,owner):
 me=OWNER if owner else OTHER; name='soft1cee' if owner else 'tester'
 now=int(time.time())
 user={'id':me,'aud':'authenticated','role':'authenticated','email':name+'@accounts.softfarm.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
 session={'access_token':b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':now+3600,'iat':now})+'.fake','refresh_token':'fake-refresh','expires_in':3600,'expires_at':now+3600,'token_type':'bearer','user':user}
 base={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'adminRevision':0,'plotRevision':2}
 page=browser.new_page(viewport={'width':1440,'height':900});errors=[];reqs=[];sockets=[];saved=copy.deepcopy(base)
 def handler(route):
  nonlocal saved
  req=route.request;path=urlparse(req.url).path;reqs.append(path);body=None
  headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
  if req.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
  if path=='/auth/v1/token':body=session
  elif path=='/auth/v1/user':body=user
  elif path=='/rest/v1/profiles':body=[{'id':FRIEND,'username':'friend'}] if 'in.' in req.url else {'id':me,'username':name,'is_admin':False,'created_at':user['created_at']}
  elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
  elif path=='/rest/v1/coop_rooms':body=[{'owner_id':FRIEND}] if 'in.' in req.url else None
  elif path=='/rest/v1/friend_requests':body=[] if 'pending' in req.url else [{'id':'44444444-4444-4444-8444-444444444444','sender_id':me,'recipient_id':FRIEND,'status':'accepted'}]
  elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
  elif path=='/rest/v1/rpc/coop_join':body=copy.deepcopy(base)
  elif path=='/rest/v1/rpc/farm_is_staff':body=False
  elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':24,'otherTilled':0,'otherPlanted':0}
  elif path=='/rest/v1/rpc/coop_growth_percent':body=20
  elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
  elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
  elif path.startswith('/rest/v1/rpc/'):body=None
  elif path.startswith('/rest/v1/'):body=[]
  route.fulfill(status=200,headers=headers,body=json.dumps(body))
 page.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).hostname in ('127.0.0.1','localhost','mock.invalid') else r.abort())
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
    if topic.startswith('realtime:coop-'):
     sockets.append((sock,join,topic));sock.send(json.dumps([join,None,topic,'presence_state',{}]))
   elif event in ('heartbeat','phx_leave','presence','broadcast'):
    sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
  sock.on_message(incoming)
 page.route_web_socket('wss://mock.invalid/**',ws);page.on('pageerror',lambda e:errors.append(str(e)))
 def expose(route):
  response=route.fetch()
  route.fulfill(response=response,body=response.text()+"\nObject.defineProperty(window,'kittenTestScene',{get:()=>game?.scene.getScene('farm')});")
 def fixture(route):
  response=route.fetch();source=response.text();assert PROD_FP in source
  route.fulfill(response=response,body=source.replace(PROD_FP,TEST_FP))
 page.route('**/src/startGame.ts*',expose)
 page.route('**/src/world/thangthang.ts*',fixture)
 noon=now-now%1440+720
 page.clock.set_fixed_time(datetime.fromtimestamp(noon,tz=timezone.utc))
 page.goto(url)
 page.locator('#gate-username').fill(name);page.locator('#gate-password').fill('fakepass123');page.locator('#login-submit').click()
 page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
 page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
 page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
 page.wait_for_function("kittenTestScene?.thangThang?.sprite?.visible",timeout=15000)
 check(page.evaluate("kittenTestScene.thangThang.sprite.texture.frameTotal")>=36,'loaded 36 actual game sprite frames')
 before=page.evaluate("kittenTestScene.thangThang.motion.position")
 page.keyboard.down('d');page.wait_for_timeout(2800);page.keyboard.up('d');page.wait_for_timeout(1000)
 if owner:
  page.wait_for_function("Math.hypot(kittenTestScene.thangThang.motion.position.x-kittenTestScene.position.x,kittenTestScene.thangThang.motion.position.y-kittenTestScene.position.y)<28",timeout=12000)
  page.wait_for_function("['rub','lie','sleep'].includes(kittenTestScene.thangThang.motion.pose)",timeout=10000)
  check(True,'actual owner moves away, kitten follows and rubs feet')
  page.screenshot(path=str(out/'owner-rub.png'))
  page.wait_for_function("kittenTestScene.thangThang.motion.pose==='sleep'",timeout=8000)
  page.screenshot(path=str(out/'owner-sleep.png'))
 else:
  check(page.evaluate("Math.hypot(kittenTestScene.thangThang.motion.position.x-816,kittenTestScene.thangThang.motion.position.y-336)<260"),'other account kitten stays around cottage')
  check(not page.evaluate("kittenTestScene.thangThang.motion.focusId"),'other player does not acquire kitten focus')
 # Actual pointer hit: camera world view -> screen.
 point=page.evaluate("""()=>{const s=kittenTestScene,c=s.cameras.main,k=s.thangThang.sprite;return {x:(k.x-c.worldView.x)*c.zoom+c.x,y:(k.y-15-c.worldView.y)*c.zoom+c.y}}""")
 if 0<point['x']<1440 and 0<point['y']<900:
  page.mouse.move(point['x'],point['y']);page.wait_for_timeout(350)
  check(page.evaluate("kittenTestScene.thangThang.label.text==='ถังถัง' && kittenTestScene.thangThang.label.visible"),'hover reveals Thai name')
  page.screenshot(path=str(out/('owner-label.png' if owner else 'other-label.png')))
  page.mouse.move(50,50);page.wait_for_timeout(150)
  check(not page.evaluate("kittenTestScene.thangThang.label.visible"),'moving away hides name')
 # Existing real UI joins a friend's Co-op with mock responses.
 click_farm_menu(page,'account')
 page.locator('.account-tabs button[data-tab=friends]').click()
 page.locator('#friend-list [data-action=visit-friend]').click()
 page.locator('#coop-location').wait_for(state='visible',timeout=15000)
 page.wait_for_function("kittenTestScene.thangThang.room===kittenTestScene.coopOwner",timeout=15000)
 if owner:
  page.keyboard.down('d');page.wait_for_timeout(2300);page.keyboard.up('d')
  page.wait_for_function("Math.hypot(kittenTestScene.thangThang.motion.position.x-kittenTestScene.position.x,kittenTestScene.thangThang.motion.position.y-kittenTestScene.position.y)<28",timeout=12000)
  page.wait_for_function("['rub','lie','sleep'].includes(kittenTestScene.thangThang.motion.pose)",timeout=12000)
  check(True,'owner takes kitten into actual Co-op visit and gets affection there')
  page.screenshot(path=str(out/'coop-owner.png'))
 else:
  check(bool(sockets),'co-op channel connected')
  sock,join,topic=sockets[-1]
  def peer(id,name,x,y,hidden=False):
   payload={'id':id,'name':name,'x':x,'y':y,'outfit':'gardener-man','hidden':hidden}
   sock.send(json.dumps([join,None,topic,'broadcast',{'type':'broadcast','event':'position','payload':payload}]))
  peer(FRIEND,'soft1cee',920,304)
  page.wait_for_timeout(1000)
  check(not page.evaluate('kittenTestScene.thangThang.motion.focusId'),'matching display name alone does not get owner behavior')
  peer(FRIEND,'friend',920,304)
  peer(OWNER,'soft1cee',1060,304)
  page.wait_for_function("kittenTestScene.thangThang.motion.focusId!==null",timeout=8000)
  page.wait_for_function("Math.hypot(kittenTestScene.thangThang.motion.position.x-1060,kittenTestScene.thangThang.motion.position.y-304)<29",timeout=10000)
  page.wait_for_function("['rub','lie','sleep'].includes(kittenTestScene.thangThang.motion.pose)",timeout=10000)
  check(True,'other client sees kitten follow and rub only verified owner peer')
  peer(OWNER,'soft1cee',1060,304,True);page.wait_for_function("kittenTestScene.thangThang.motion.focusId===null",timeout=7000)
  check(True,'owner peer departure releases kitten')
 check(not errors,'no actual browser exceptions '+str(errors))
 check(all('thangthang' not in path.lower() and 'kitten' not in path.lower() for path in reqs),'no new NPC endpoint or persistence')
 page.close()
with sync_playwright() as p:
 browser=p.chromium.launch(channel='chrome',headless=True,args=['--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
 run(browser,True)
 run(browser,False)
 browser.close()
