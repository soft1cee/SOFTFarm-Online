"""Real game dry crop marker visual regression; fake local accounts, no live DB."""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4334/')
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
    for crop,col in zip(durations,[4,5,6,7,8]):
        for row,fraction in [(10,None),(11,.37),(12,1.25)]:
            t=watered(durations[crop],fraction)
            plots.append({'col':col,'row':row,'tilled':True,'tilledBy':me,'plantedBy':me,'plantedAt':now-720000 if t is None else t,'wateredAt':t,'cropId':crop,'cropLevel':1})
    plots.extend([
        {'col':9,'row':10,'tilled':True,'tilledBy':me,'plantedAt':None,'wateredAt':None,'cropId':None,'cropLevel':None},
        {'col':9,'row':11,'tilled':True,'tilledBy':'22222222-2222-4222-8222-222222222222','plantedBy':'22222222-2222-4222-8222-222222222222','plantedAt':now-1000,'wateredAt':None,'cropId':'turnip','cropLevel':1},
        {'col':9,'row':12,'tilled':True,'plantedAt':now-1000,'wateredAt':None,'cropId':'turnip','cropLevel':1},
    ])
    return {'version':1,'gold':1000,'level':4,'exp':21,'seeds':15,'turnips':4,'seedInventory':{'turnip-lv1':8,'carrot-lv1':7},'harvestInventory':{'turnip':4},'player':{'x':576,'y':432},'animals':[],'queue':[],'plots':plots,'houseLevel':3,'activeTool':'harvest','adminRevision':0,'seedGiftRevision':0,'plotRevision':10,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
async def run(browser,width,height):
    saved=fixture();original=copy.deepcopy(saved);requests=[];errors=[];mutations=[];resources=[];sockets={}
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
    # Test-only access to the actual running scene, injected into the local Vite response.
    # No production code or game-state mutation is exposed.
    async def expose(route):
        response=await route.fetch()
        await route.fulfill(response=response,body=(await response.text())+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
    await page.route('**/src/startGame.ts*',expose)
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
                sockets[topic]=(socket,join,changes)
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
    async def markers():
        return await page.evaluate("Array.from(window.testFarm().dryCropMarkers.keys()).sort()")
    expect_keys=['4,10','5,10','6,10','7,10','8,10','9,12']
    check(await markers()==expect_keys,'only own planted dry crops marked, legacy own included; growing, ready, tilled, foreign excluded')
    check(await page.evaluate("new Set(Array.from(window.testFarm().dryCropMarkers.values()).map(x=>x.texture.key)).size===1"),'one shared texture')
    check(await page.evaluate("Array.from(window.testFarm().dryCropMarkers.values()).every(x=>!x.input)"),'markers cannot intercept clicks')
    y0=await page.evaluate("window.testFarm().dryCropMarkers.get('4,10').y")
    count=len(mutations)
    await page.wait_for_timeout(500)
    y1=await page.evaluate("window.testFarm().dryCropMarkers.get('4,10').y")
    check(y0!=y1 or await page.evaluate("window.testFarm().dryCropMarkers.get('4,10').alpha<1"),'local subtle pulse active')
    check(len(mutations)==count,'animation sends no writes')
    out=Path(os.environ.get('DRY_CROP_SCREENSHOTS','dry-crop-screenshots'));out.mkdir(parents=True,exist_ok=True)
    await page.screenshot(path=str(out/f'water-needed-{width}.png'))
    async def click_plot(col,row):
        x,y=await page.evaluate("([col,row])=>{const s=window.testFarm(),c=s.cameras.main,p=s.plotViews.get(col+','+row);if(!p)throw Error('missing logical plot');return [(p.x-c.worldView.x)*c.zoom,(p.y-c.worldView.y)*c.zoom]}",[col,row])
        if width<500:await page.touchscreen.tap(x,y)
        else:await page.mouse.click(x,y)
    await page.locator('[data-tool=water]').click()
    await click_plot(6,10)
    await page.wait_for_timeout(1400)
    check('6,10' not in await markers(),'watering actual dry plot clears marker immediately')
    check(next(p for p in saved['plots'] if p['col']==6 and p['row']==10)['wateredAt'] is not None,'manual watering persisted through original game action')
    # New authoritative server event waters another crop, then a late stale event tries restoring dryness.
    topic='realtime:softfarm-'+me
    socket,join,changes=sockets[topic]
    sub=next(i+1 for i,c in enumerate(changes) if c.get('table')=='farms')
    async def emit(snapshot):
        snap=copy.deepcopy(snapshot);snap['saveSource']='another-tab'
        data={'schema':'public','table':'farms','commit_timestamp':'2026-12-27T12:00:00Z','type':'UPDATE','errors':None,'columns':[{'name':'snapshot','type':'jsonb'},{'name':'owner_id','type':'uuid'}],'record':{'snapshot':snap,'owner_id':me},'old_record':{'owner_id':me}}
        socket.send(json.dumps([join,None,topic,'postgres_changes',{'ids':[sub],'data':data}]))
        await page.wait_for_timeout(400)
    stale=copy.deepcopy(saved);saved['plotRevision']=11
    next(p for p in saved['plots'] if p['col']==7 and p['row']==10)['wateredAt']=now
    await emit(saved);check('7,10' not in await markers(),'newer network watering clears marker')
    await emit(stale);check('7,10' not in await markers(),'stale network snapshot cannot resurrect dry marker')
    rain=now//3600000*3600000+960000
    await page.clock.set_fixed_time(datetime.fromtimestamp(rain/1000,tz=timezone.utc))
    await page.locator('[data-tool=seed]').click()
    await click_plot(9,10)
    await page.wait_for_timeout(1400)
    planted=next(p for p in saved['plots'] if p['col']==9 and p['row']==10)
    check(planted['plantedAt'] is not None and planted['wateredAt'] is not None,'rain auto-water actual planted seed')
    check('9,10' not in await markers(),'auto-watered seed never shows dry marker')
    await page.screenshot(path=str(out/f'water-cleared-{width}.png'))
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1440,900),(390,844)]:await run(browser,width,height)
        await browser.close()
asyncio.run(main())
