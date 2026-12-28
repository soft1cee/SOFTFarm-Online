"""Mobile gesture integration: actual Chromium CDP touches, local mock only."""
import asyncio,base64,copy,json,os,time
engine=os.environ.get("GESTURE_BROWSER","chromium")
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from farm_menu_test import aclick_farm_menu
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
    return {'version':1,'gold':1000,'level':4,'exp':21,'seeds':15,'turnips':4,'seedInventory':{'turnip-lv1':8,'carrot-lv1':7},'harvestInventory':{'turnip':4},'player':{'x':400,'y':624},'animals':[],'queue':[],'plots':[{'col':4,'row':10,'tilled':True,'tilledBy':me,'plantedBy':me,'plantedAt':now-720000,'wateredAt':now-720000,'cropId':'turnip','cropLevel':1}],'houseLevel':3,'activeTool':'hoe','adminRevision':0,'seedGiftRevision':0,'plotRevision':10,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
async def run(browser,width,height):
    saved=fixture()
    if width<500:saved['player']={'x':336,'y':640} # approach the crop so it is visible on a phone
    original=copy.deepcopy(saved);requests=[];errors=[];mutations=[];resources=[];sockets={}
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=True,is_mobile=engine=='webkit')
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
    cdp=await page.context.new_cdp_session(page) if engine=='chromium' else None
    # Playwright WebKit exposes real touchscreen.tap but no CDP multitouch API.
    # Use actual WebKit DOM PointerEvents for multi-finger motion in that engine,
    # with real touchscreen.tap for the crop mutation assertion.
    held={}
    async def touch(kind,*points):
        if cdp:
            await cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y,'id':i} for i,x,y in points]})
            return
        if kind=='touchStart':
            for i,x,y in points:held[i]=(x,y)
            items=points;event='pointerdown'
        elif kind=='touchMove':
            for i,x,y in points:held[i]=(x,y)
            items=points;event='pointermove'
        else:
            items=[(i,x,y) for i,(x,y) in held.items()];held.clear();event='pointerup' if kind=='touchEnd' else 'pointercancel'
        await page.evaluate("([event,items])=>{const canvas=document.querySelector('#game canvas');for(const [id,x,y] of items){canvas.dispatchEvent(new PointerEvent(event,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:id,isPrimary:id===1,clientX:x,clientY:y,buttons:event==='pointerup'||event==='pointercancel'?0:1}));}}",[event,items])
    async def position():return await page.evaluate("()=>({...window.testFarm().position})")
    async def plots():return await page.evaluate("()=>Array.from(window.testFarm().farm.plots.keys()).sort()")
    async def axes():return await page.evaluate("()=>({...window.testFarm().gestureAxes})")
    async def screen(col,row):
        x,y=await page.evaluate("async([col,row])=>{const {plotPoint}=await import('/src/world/gardenLayout.ts'),p=plotPoint(col,row),c=window.testFarm().cameras.main;return [(p.x-c.worldView.x)*c.zoom,(p.y-c.worldView.y)*c.zoom]}",[col,row])
        check(await page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.tagName==='CANVAS'",[x,y]),'target visible on canvas '+str((col,row,x,y)))
        return x,y
    async def visible_empty_target():
        return await page.evaluate("""()=>{for(const p of [[170,260],[130,240],[190,220],[160,330],[220,280]])if(document.elementFromPoint(...p)?.tagName==='CANVAS')return p;throw Error('no free canvas')}""")
    start_plots=await plots();start=await position()
    x,y=await screen(4,11)
    await touch('touchStart',(1,x,y))
    await page.wait_for_timeout(120)
    check(await plots()==start_plots,'touch-down on empty crop never tills prematurely')
    await touch('touchMove',(1,x+68,y))
    await page.wait_for_timeout(520)
    moved=await position()
    check(moved['x']>start['x']+30 and abs(moved['y']-start['y'])<3,'one-finger drag walks in displacement direction')
    check(await plots()==start_plots,'drag starting directly on crop never tills')
    await touch('touchEnd')
    stopped=await position();await page.wait_for_timeout(280)
    check(await axes()=={'x':0,'y':0} and abs((await position())['x']-stopped['x'])<2,'release stops joystick without stale movement')
    # Drag from open canvas, then move back into deadzone.
    x,y=await visible_empty_target();await touch('touchStart',(1,x,y));await touch('touchMove',(1,x,y-64));await page.wait_for_timeout(270)
    check((await axes())['y']<-.9,'vertical movement follows finger')
    await touch('touchMove',(1,x,y));await page.wait_for_timeout(100)
    check(await axes()=={'x':0,'y':0},'return to deadzone stops movement')
    await touch('touchCancel');check(await axes()=={'x':0,'y':0},'touchcancel clears axes')
    # Real two-finger pinch, check the camera-world anchor stays under midpoint.
    x,y=150,250
    check(await page.evaluate("([x,y])=>[x-35,x+35,x-65,x+65].every(px=>document.elementFromPoint(px,y)?.tagName==='CANVAS')",[x,y]),'pinch fingers touch free canvas')
    pos=await position();world_before=await page.evaluate("([x,y])=>{const c=window.testFarm().cameras.main,p=c.getWorldPoint(x,y);return [p.x,p.y,c.zoom]}",[x,y])
    await touch('touchStart',(1,x-35,y),(2,x+35,y))
    await touch('touchMove',(1,x-62,y),(2,x+62,y));await page.wait_for_timeout(330)
    world_after=await page.evaluate("([x,y])=>{const c=window.testFarm().cameras.main,p=c.getWorldPoint(x,y);return [p.x,p.y,c.zoom]}",[x,y])
    check(world_after[2]>world_before[2]+.4,'pinch zoom increases camera zoom')
    check(abs(world_after[0]-world_before[0])<3 and abs(world_after[1]-world_before[1])<3,'pinch retains world anchor under midpoint')
    check(await position()==pos and await plots()==start_plots and await axes()=={'x':0,'y':0},'pinch neither moves nor farms')
    await touch('touchEnd')
    await page.wait_for_timeout(200)
    check(await position()==pos and await plots()==start_plots,'both pinch releases never farm')
    # Pinch back out to make existing crop visible, then actual short tap once.
    await touch('touchStart',(1,x-62,y),(2,x+62,y));await touch('touchMove',(1,x-35,y),(2,x+35,y));await touch('touchEnd');await page.wait_for_timeout(180)
    await page.locator('[data-tool=harvest]').click()
    px,py=await screen(4,10)
    await page.touchscreen.tap(px,py);await page.wait_for_timeout(1600)
    check('4,10' not in await plots() and not any(p['col']==4 and p['row']==10 for p in saved['plots']),'real short tap harvests exact crop and persists')
    check(saved['harvestInventory']['turnip']==6,'short tap does not double-award')
    # Drag and then open menu; blocked world gesture clears and cannot restart
    # until a fresh touch. Opening/closing ordinary UI with mouse is intentional.
    x,y=await visible_empty_target();await touch('touchStart',(1,x,y));await touch('touchMove',(1,x+48,y));await page.wait_for_timeout(150)
    await aclick_farm_menu(page,'account');await page.wait_for_timeout(100)
    check(await axes()=={'x':0,'y':0},'menu opening cancels held canvas drag')
    await touch('touchEnd');await page.locator('#account-close').click()
    x,y=await visible_empty_target();await touch('touchStart',(1,x,y));await touch('touchMove',(1,x+48,y));await page.wait_for_timeout(100)
    await page.evaluate("window.dispatchEvent(new Event('blur'))")
    check(await axes()=={'x':0,'y':0},'window blur clears active axes');await touch('touchEnd')
    x,y=await visible_empty_target();await touch('touchStart',(1,x,y));await touch('touchMove',(1,x+48,y));await page.wait_for_timeout(100)
    await page.set_viewport_size({'width':844,'height':390});await page.wait_for_timeout(300)
    check(await axes()=={'x':0,'y':0},'orientation/viewport resize clears active axes');await touch('touchEnd')
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await (p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']) if engine=='chromium' else p.webkit.launch(headless=True))
        await run(browser,390,844)
        await browser.close()
asyncio.run(main())
