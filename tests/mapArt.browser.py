"""Original map art smoke test; mocked network only. Preserved saved plot coords,
enlarged pond and bridge, animal access and existing crop/coop regression tests."""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect
url=os.environ['ADMIN_TEST_URL'];assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def check(cond,msg):
 assert cond,msg
 print('PASS:',msg,flush=True)
async def run(browser,width,height,spot,kind):
 seconds=int(time.time());noon=seconds-(seconds%1440)+720
 plots=[{'col':-8,'row':9,'tilled':True,'wateredAt':None,'plantedAt':None,'cropId':None,'cropLevel':None,'tilledBy':me},{'col':4,'row':10,'tilled':True,'wateredAt':noon*1000-20000000,'plantedAt':noon*1000-20000000,'cropId':'turnip','cropLevel':1,'tilledBy':me,'plantedBy':me}]
 saved={'version':1,'gold':18000,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'wooden-rod':1,'fishing-bait':4},'player':dict(x=spot[0],y=spot[1]),'animals':[],'queue':[],'plots':copy.deepcopy(plots),'houseLevel':2,'activeTool':'fish' if kind=='pond' else 'hoe','adminRevision':0,'plotRevision':2,'animalZoneUnlocked':True,'animalZonesUnlocked':{'chicken':True,'pig':True,'cow':True}}
 page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500);errors=[];fish=[];posted=[]
 async def handler(route):
  nonlocal saved
  req=route.request;method=req.method;path=urlparse(req.url).path
  headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
  if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
  body=None;status=200
  if path=='/auth/v1/token':body=session
  elif path=='/auth/v1/user':body=user
  elif path=='/rest/v1/profiles':body={'id':me,'username':'tester','is_admin':False}
  elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
  elif path=='/rest/v1/farm_removed_accounts':body=None
  elif path=='/rest/v1/coop_rooms':body=None
  elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state'];posted.append(copy.deepcopy(saved))
  elif path=='/rest/v1/rpc/farm_fishing':
   args=json.loads(req.post_data);fish.append(args);x,y=args['spot_x'],args['spot_y']
   # These actual entry-point checks use the bridge center and south shoreline.
   assert (1024<=x<=1348 and 814<=y<=862) or (1130<=x<=1240 and 1228<=y<=1272)
   saved['adminRevision']+=1;saved['saveSource']='fishing'
   if args['action']=='cast':
    saved['harvestInventory']['fishing-bait']-=1;saved['fishingReadyAt']=noon*1000-1
    body={'state':copy.deepcopy(saved),'reward':None,'waitMs':0}
   else:
    saved['harvestInventory']['fish-carp']=1;saved['fishingReadyAt']=None
    body={'state':copy.deepcopy(saved),'reward':'fish-carp','waitMs':0}
  elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':24,'otherTilled':0,'otherPlanted':0}
  elif path=='/rest/v1/rpc/farm_is_staff':body=False
  elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
  elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
  elif path.startswith('/rest/v1/rpc/'):body=None
  elif path.startswith('/rest/v1/'):body=[]
  await route.fulfill(status=status,headers=headers,body=json.dumps(body))
 await page.route('https://mock.invalid/**',handler)
 def ws(socket):
  def incoming(raw):
   if not isinstance(raw,str):return
   d=json.loads(raw)
   if not isinstance(d,list):return
   join,ref,topic,event,payload=d
   if event=='phx_join':
    changes=payload.get('config',{}).get('postgres_changes',[])
    socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
   elif event in ('heartbeat','phx_leave','presence','broadcast'):
    socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
  socket.on_message(incoming)
 await page.route_web_socket('wss://mock.invalid/**',ws);page.on('pageerror',lambda e:errors.append(str(e)))
 await page.clock.set_fixed_time(datetime.fromtimestamp(noon,tz=timezone.utc))
 start=time.monotonic();await page.goto(url);await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
 await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
 await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
 await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
 await page.wait_for_timeout(2000)
 print('ready elapsed',round(time.monotonic()-start,2),'s',flush=True)
 out=Path(os.environ['MAP_ART_SCREENSHOTS']);out.mkdir(parents=True,exist_ok=True);await page.screenshot(path=str(out/f'{kind}-{spot[0]}-{spot[1]}-{width}.png'))
 if kind=='pond':
  await expect(page.locator('#fishing-hud')).to_be_visible();await expect(page.locator('#fish-cast')).to_be_enabled()
  await page.locator('#fish-cast').click()
  await expect(page.locator('#fish-cast')).to_be_enabled(timeout=15000)
  await page.wait_for_timeout(500)
  await page.locator('#fish-cast').click()
  await expect(page.locator('#fishing-catch')).to_be_visible(timeout=15000)
  check([f['action'] for f in fish]==['cast','reel'],'cast and reel at enlarged pond shore or bridge')
  check(saved['harvestInventory']['fishing-bait']==3 and saved['harvestInventory']['fish-carp']==1,'exact one bait consumed and fish received')
  if width>500 and spot[1]==832:
   await page.keyboard.down('d');await page.wait_for_timeout(2500);await page.keyboard.up('d')
   await aclick_farm_menu(page,'account');await page.locator('#auth-save').click();await page.wait_for_timeout(800)
   check(saved['player']['x']>1380 and abs(saved['player']['y']-832)<2,'real keyboard movement traverses bridge to eastern path')
 else:
  await aclick_farm_menu(page,'account');await page.locator('#auth-save').click();await page.wait_for_timeout(800)
 check([(p['col'],p['row'],p.get('cropId')) for p in saved['plots']]==[(p['col'],p['row'],p.get('cropId')) for p in plots],'both original and western-extension saved plot/crop IDs preserved')
 check(not errors,'no page errors '+str(errors));await page.close()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
  for w,h in [(1440,900),(390,844)]:
   await run(browser,w,h,(1184,832),'pond')
   await run(browser,w,h,(816,304),'farm')
   await run(browser,w,h,(1184,1250),'pond')
  await run(browser,1440,900,(1460,320),'pens')
  await browser.close()
asyncio.run(main())
