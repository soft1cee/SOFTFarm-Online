"""Local actual Phaser game, all eight original/new profiles and movement.
Mock Supabase only. No production account or data."""
import asyncio,base64,copy,json,os,time
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright
URL=os.environ['ADMIN_TEST_URL'];assert urlparse(URL).hostname in ('127.0.0.1','localhost')
ME='11111111-1111-4111-8111-111111111111'
user={'id':ME,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':ME,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
names=['gardener-man','gardener-woman','owner-man','owner-woman','owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal']
async def run(browser,width,height,name):
 state={'version':1,'gold':1234,'level':3,'exp':0,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'hoe','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
 page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500);errors=[]
 async def handler(route):
  nonlocal state
  req=route.request;method=req.method;path=urlparse(req.url).path
  headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
  if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
  body=None
  if path=='/auth/v1/token':body=session
  elif path=='/auth/v1/user':body=user
  elif path=='/rest/v1/profiles':body={'id':ME,'username':'tester','is_admin':False}
  elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(state)}
  elif path=='/rest/v1/farm_characters':body={'selected':name,'unlocked':names}
  elif path=='/rest/v1/rpc/save_game_farm':state=json.loads(req.post_data)['state']
  elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
  elif path=='/rest/v1/rpc/farm_is_staff':body=False
  elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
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
 await page.route_web_socket('wss://mock.invalid/**',ws);page.on('pageerror',lambda e:errors.append(str(e)))
 await page.goto(URL)
 await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
 await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
 await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
 await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
 await page.wait_for_timeout(800)
 await page.evaluate("""async()=>{const src=performance.getEntriesByType('resource').find(e=>e.name.includes('/phaser.js'));if(!src)throw Error('Phaser not loaded');const Phaser=(await import(src.name)).default;const proto=Phaser.GameObjects.Sprite.prototype,original=proto.setFrame;window.profileFrames=[];proto.setFrame=function(frame,...args){window.profileFrames.push([this.texture?.key,Number(frame)]);return original.call(this,frame,...args)}}""")
 dest=Path(os.environ['PROFILE_SHOTS']);dest.mkdir(exist_ok=True)
 for key in ['d','a','s','w']:
  await page.keyboard.down(key);await page.wait_for_timeout(360)
  if key=='d':await page.screenshot(path=str(dest/f'{name}-{width}-east-walk.png'))
  await page.keyboard.up(key);await page.wait_for_timeout(120)
  if key in ['d','a']:await page.screenshot(path=str(dest/f'{name}-{width}-{key}-idle.png'))
 key='farmer' if name=='gardener-man' else name
 frames=set(f[1] for f in await page.evaluate('window.profileFrames') if f[0]==key)
 stride=3 if name in names[:4] else 4
 for row in range(4):
  assert {row*stride,row*stride+1,row*stride+2}<=frames,(name,row,frames)
 assert not errors,(name,errors)
 assert state['gold']==1234
 print('PASS',name,width,'all 4 directions, idle and both walk poses, no page errors',flush=True)
 await page.close()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
  for n in names:await run(browser,1280,800,n)
  for n in ['gardener-woman','owner-moonfox']:await run(browser,390,844,n)
  await browser.close()
asyncio.run(main())
