"""Real game crop growth visual regression; fake local accounts, no live DB."""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4326/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
# Pick an artificial noon outside rainy minutes for the entire test fixture.
now=int(time.time())//1440*1440+720
while not (1600<now%3600<3450): now-=1440
now*=1000
durations={'turnip':90000,'carrot':120000,'potato':180000,'tomato':240000,'pumpkin':360000}
def clock(t):
    return t+(t//3600000*600000+min(600000,max(0,t%3600000-900000)))/2
def watered(duration,fraction):
    if fraction is None:return None
    lo=now-duration*2;hi=now
    target=clock(now)-duration*fraction
    while hi-lo>1:
        mid=(lo+hi)//2
        if clock(mid)>target:hi=mid
        else:lo=mid
    return lo
def fixture():
    plots=[]
    for (crop,duration),row in zip(durations.items(),[10,11,12,14,15]):
        for col,fraction in zip([4,5,6,7,8,9],[None,.15,.37,.59,.83,1.25]):
            t=watered(duration,fraction)
            plots.append({'col':col,'row':row,'tilled':True,'tilledBy':me,'plantedBy':me,'plantedAt':now-720000 if t is None else t,'wateredAt':t,'cropId':crop,'cropLevel':1})
    return {'version':1,'gold':1000,'level':4,'exp':21,'seeds':15,'turnips':4,'seedInventory':{'turnip-lv1':8,'carrot-lv1':7},'harvestInventory':{'turnip':4},'player':{'x':544,'y':528},'animals':[],'queue':[],'plots':plots,'houseLevel':3,'activeTool':'harvest','adminRevision':0,'seedGiftRevision':0,'plotRevision':10,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
async def run(browser,width,height):
    saved=fixture();original=copy.deepcopy(saved);requests=[];errors=[];mutations=[];resources=[]
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
    async def handler(route):
        req=route.request;method=req.method;parsed=urlparse(req.url);path=parsed.path
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        requests.append((method,path))
        body=None
        if path=='/auth/v1/token':body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/rest/v1/profiles':body={'id':me,'is_admin':False,'username':'tester'}
        elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
        elif path in ('/rest/v1/farm_removed_accounts','/rest/v1/coop_rooms'):body=None
        elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':[]}
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':30,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
        elif path=='/rest/v1/rpc/farm_seed_gift_preference':body=False
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path=='/rest/v1/rpc/save_game_farm':
            mutations.append(path); saved.update(json.loads(req.post_data)['state'])
        elif path in ['/rest/v1/rpc/coop_act','/rest/v1/rpc/coop_harvest_batch','/rest/v1/rpc/coop_water_batch']:mutations.append(path)
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        await route.fulfill(status=200,headers=headers,body=json.dumps(body))
    await page.route('https://mock.invalid/**',handler)
    def ws(socket):
        def incoming(raw):
            if not isinstance(raw,str):return
            try:d=json.loads(raw)
            except:return
            if not isinstance(d,list):return
            join,ref,topic,event,payload=d
            if event=='phx_join':
                changes=payload.get('config',{}).get('postgres_changes',[])
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
            elif event in ('heartbeat','phx_leave','presence','broadcast'):
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
        socket.on_message(incoming)
    await page.route_web_socket('wss://mock.invalid/**',ws)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda req:resources.append(req.url))
    await page.clock.set_fixed_time(datetime.fromtimestamp(now/1000,tz=timezone.utc))
    await page.goto(url)
    await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
    await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
    await page.wait_for_timeout(1800)
    out=Path(os.environ.get('CROP_ART_SCREENSHOTS','crop-art-screenshots'));out.mkdir(parents=True,exist_ok=True)
    prefix=os.environ.get('CROP_ART_VARIANT','redrawn')
    await page.screenshot(path=str(out/f'{prefix}-{width}.png'))
    if os.environ.get('CROP_ART_BASELINE')!='1':
        phaser=next((r for r in resources if 'phaser.js' in r and '127.0.0.1' in r),None)
        assert phaser,resources[:30]
        await page.evaluate("""async(url)=>{const Phaser=(await import(url)).default;const proto=Phaser.GameObjects.Image.prototype,original=proto.setTexture;window.cropFrames=[];proto.setTexture=function(key,...args){if(typeof key==='string'&&key.startsWith('crop-art:'))window.cropFrames.push(key);return original.call(this,key,...args)}}""",phaser)
        before=len(mutations)
        # Advancing only the local clock should visibly change several sprites
        # without invoking a farm write or changing a saved timestamp.
        await page.clock.set_fixed_time(datetime.fromtimestamp((now+25000)/1000,tz=timezone.utc))
        await page.wait_for_timeout(1200)
        frames=await page.evaluate('window.cropFrames')
        check(any(x.startswith('crop-art:turnip:') for x in frames) and any(x.startswith('crop-art:carrot:') for x in frames),'local intermediate sprites advance for real crops')
        check(len(mutations)==before,'visual growth does not issue farming or save mutations')
        await page.screenshot(path=str(out/f'{prefix}-advanced-{width}.png'))
    check(saved['plots']==original['plots'] and saved['gold']==original['gold'] and saved['seedInventory']==original['seedInventory'] and saved['harvestInventory']==original['harvestInventory'],'mock planted addresses, timestamps, inventory and economy preserved')
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1440,900),(390,844)]:await run(browser,width,height)
        await browser.close()
asyncio.run(main())
