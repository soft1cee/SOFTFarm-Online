"""Actual game mobile responsive layout regression, mock Supabase only."""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from playwright.async_api import async_playwright,expect
from urllib.parse import urlparse
URL=os.environ['ADMIN_TEST_URL'];assert urlparse(URL).hostname in ('127.0.0.1','localhost')
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'tester@accounts.softfarm.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
out=Path(os.environ['TEMP'])/'softfarm-mobile-ui';out.mkdir(exist_ok=True)
def check(v,msg):
 assert v,msg
 print('PASS:',msg,flush=True)
async def run(browser,width,height,touch):
 errors=[];requests=[]
 saved={'version':1,'plotLayoutVersion':2,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'hoe','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
 page=await browser.new_page(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch,device_scale_factor=1)
 async def handler(route):
  nonlocal saved
  req=route.request;method=req.method;path=urlparse(req.url).path;requests.append(path)
  headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
  if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
  body=None
  if path=='/auth/v1/token':body=session
  elif path=='/auth/v1/user':body=user
  elif path=='/rest/v1/profiles':body={'id':uid,'is_admin':False,'username':'tester','created_at':'2026-12-01T00:00:00Z'}
  elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
  elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
  elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
  elif path=='/rest/v1/rpc/farm_is_staff':body=False
  elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
  elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
  elif path.startswith('/rest/v1/rpc/'):body=None
  elif path.startswith('/rest/v1/'):body=[]
  await route.fulfill(status=200,headers=headers,body=json.dumps(body))
 await page.route('https://mock.invalid/**',handler)
 def ws(sock):
  def incoming(raw):
   if not isinstance(raw,str):return
   d=json.loads(raw)
   if not isinstance(d,list):return
   join,ref,topic,event,payload=d
   if event=='phx_join':
    changes=payload.get('config',{}).get('postgres_changes',[])
    sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
   elif event in ('heartbeat','phx_leave','presence','broadcast'):sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
  sock.on_message(incoming)
 await page.route_web_socket('wss://mock.invalid/**',ws)
 page.on('pageerror',lambda e:errors.append(str(e)))
 seconds=int(time.time());noon=seconds-seconds%1440+720
 while noon%3600 not in (2160,2880):noon-=1440
 await page.clock.set_fixed_time(datetime.fromtimestamp(noon,tz=timezone.utc))
 await page.goto(URL);await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
 await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
 await page.locator('#start-screen').wait_for(state='hidden',timeout=30000);await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
 await page.wait_for_timeout(1200)
 await page.screenshot(path=str(out/f'{"before" if os.environ.get("MOBILE_BASELINE") else "after"}-{width}x{height}.png'))
 if os.environ.get('MOBILE_BASELINE'):await page.close();return
 menu=page.locator('#farm-menu-toggle');nav=page.locator('#farm-actions');pad=page.locator('.touch-dpad')
 if touch:
  await expect(menu).to_be_visible();await expect(nav).to_be_hidden();await expect(pad).to_be_hidden()
  check(await menu.get_attribute('aria-expanded')=='false','collapsed by default '+str(width))
  bounds=await menu.bounding_box();check(bounds['width']>=44 and bounds['height']>=44,'thumb-friendly toggle')
  check(await page.evaluate('''()=>{const a=document.querySelector('#farm-menu-toggle').getBoundingClientRect();return [...document.querySelectorAll('.status>*')].every(e=>{const b=e.getBoundingClientRect();return a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top})}'''),'menu does not overlap resources')
  before=len([p for p in requests if p.endswith('/farms') or p.endswith('/save_game_farm')])
  await menu.tap();await expect(nav).to_be_visible();await expect(menu).to_have_attribute('aria-expanded','true')
  visible=await nav.locator('[data-action]:visible').count();check(visible==6,'all ordinary actions accessible; staff/factory still honor hidden state')
  await page.screenshot(path=str(out/f'menu-{width}x{height}.png'))
  await page.keyboard.press('Escape');await expect(nav).to_be_hidden()
  await menu.tap()
  await page.touchscreen.tap(width*.15,height*.42);await expect(nav).to_be_hidden()
  check(len([p for p in requests if p.endswith('/farms') or p.endswith('/save_game_farm')])==before,'menu open/close/outside has no extra farm data calls')
  for action in ['shop','market','inventory','leaderboard','settings','account']:
   await menu.tap()
   await nav.locator('[data-action="'+action+'"]').tap()
   panel=page.locator('#account-modal' if action=='account' else '#shop-panel')
   await expect(panel).to_be_visible();await expect(nav).to_be_hidden();await expect(menu).to_be_hidden()
   await page.locator('#account-close' if action=='account' else '#shop-close').tap()
   await expect(menu).to_be_visible();await expect(nav).to_be_hidden()
  check(True,'all six actions open their real UI and menu automatically closes')
  await menu.tap();await page.locator('#mobile-dpad-toggle').tap();await expect(pad).to_be_visible()
  check(await page.evaluate("localStorage.getItem('softfarm.mobileDpad.v1')")=='on','D-pad opt-in local preference')
  await expect(nav).to_be_hidden()
  await page.screenshot(path=str(out/f'dpad-fallback-{width}x{height}.png'))
  check(await page.evaluate('''()=>{const a=document.querySelector('.touch-dpad').getBoundingClientRect(),b=document.querySelector('#farm-chat').getBoundingClientRect();return a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top}'''),'restored D-pad does not overlap chat')
  await page.reload();await page.locator('body.game-ready').wait_for(state='attached',timeout=30000);await page.locator('#start-screen').wait_for(state='hidden',timeout=30000);await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
  await expect(pad).to_be_visible();await expect(nav).to_be_hidden()
  await menu.tap();await page.locator('#mobile-dpad-toggle').tap();await expect(pad).to_be_hidden()
  check(await page.evaluate("localStorage.getItem('softfarm.mobileDpad.v1')")=='off','D-pad fallback restored across reload then switched off')
  tools=page.locator('#farm-hud .tool');check(await tools.count()>=4,'all farm tool controls present')
  boxes=await tools.evaluate_all('(a)=>a.map(e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,w:r.width,h:r.height}})')
  check(all(b['l']>=0 and b['r']<=width+1 and b['h']>=42 for b in boxes),'tools remain visible and tappable')
 else:
  await expect(menu).to_be_hidden();await expect(nav).to_be_visible()
  check(await nav.locator('[data-action]:visible').count()==6,'desktop actions unchanged')
  await nav.locator('[data-action=account]').click();await expect(page.locator('#account-modal')).to_be_visible();await page.locator('#account-close').click()
 check(not errors,'no browser JS errors '+str(errors))
 await page.close()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
  for width,height,touch in [(390,844,True),(844,390,True),(1280,800,False)]:await run(browser,width,height,touch)
  await browser.close()
asyncio.run(main())
