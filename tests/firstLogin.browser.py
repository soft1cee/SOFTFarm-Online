"""First-world login regression using actual entry point and a local mock only."""
import asyncio,base64,copy,json,os,time
from urllib.parse import urlparse
from playwright.async_api import async_playwright
url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4332/')
assert urlparse(url).hostname in ('localhost','127.0.0.1')
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def check(ok,msg):
    assert ok,msg
    print('PASS:',msg,flush=True)

async def run(browser,mode,width,height):
    requests=[];errors=[];saves=[];saved=None;entry_load=asyncio.Event()
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
    async def chunk(route):
        entry_load.set()
        if mode=='chunk-failure':
            # Vite production emits this event when its dynamic preload fails.
            await page.evaluate("window.dispatchEvent(new Event('vite:preloadError'))")
            await route.abort()
        else:
            await asyncio.sleep(2.4)
            await route.continue_()
    await page.route('**/src/startGame.ts*',chunk)
    await page.route('**/assets/startGame-*.js',chunk)
    async def handler(route):
        nonlocal saved
        req=route.request;method=req.method;path=urlparse(req.url).path
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        requests.append((method,path))
        body=None
        if path in ('/auth/v1/token','/auth/v1/signup'):
            body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/auth/v1/logout':return await route.fulfill(status=204,headers=headers)
        elif path=='/rest/v1/profiles':body={'id':uid,'is_admin':False,'username':'tester'}
        elif path=='/rest/v1/farms':
            body={'snapshot':copy.deepcopy(saved)} if saved else None
        elif path in ('/rest/v1/coop_rooms','/rest/v1/farm_removed_accounts'):body=None
        elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
        elif path=='/rest/v1/rpc/farm_seed_gift_preference':body=False
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path=='/rest/v1/rpc/save_game_farm':
            payload=json.loads(req.post_data);saves.append(payload)
            if payload['source']=='initial-farm':
                if saved is None:saved=copy.deepcopy(payload['state'])
                # Simulate a persisted result different from the client's default;
                # initial boot must use the canonical save rather than defaults.
                if mode=='lost-response':
                    saved['gold']=917
                    return await route.fulfill(status=503,headers=headers,body=json.dumps({'message':'connection interrupted','code':'500'}))
                if mode=='canonical':saved['gold']=917
                await asyncio.sleep(.4)
            else:saved=copy.deepcopy(payload['state'])
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        return await route.fulfill(status=200,headers=headers,body=json.dumps(body))
    await page.route('https://mock.invalid/**',handler)
    async def ws(sock):
        async def incoming(raw):
            if isinstance(raw,bytes):return
            try:join,ref,topic,event,payload=json.loads(raw)
            except (ValueError,TypeError):return
            if event=='phx_join':
                changes=payload.get('config',{}).get('postgres_changes',[])
                sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
            elif event in ('heartbeat','phx_leave','presence','broadcast'):
                sock.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
        sock.on_message(incoming)
    await page.route_web_socket('wss://mock.invalid/**',ws)
    page.on('pageerror',lambda e:errors.append(str(e)))
    await page.goto(url)
    await page.locator('#gate-username').fill('tester')
    await page.locator('#gate-password').fill('fakepass123')
    await page.locator('#signup-submit' if mode=='signup' else '#login-submit').click()
    try:await asyncio.wait_for(entry_load.wait(),20)
    except TimeoutError:
        print("STATUS",ascii(await page.locator("#login-status").inner_text()),requests,errors,flush=True);raise
    if mode=='chunk-failure':
        await page.locator('#login-retry').wait_for(state='visible',timeout=15000)
        check(await page.locator('#start-screen').is_visible(),'failed chunk retains login and explicit refresh recovery')
        check(not saves,'failed chunk does not write a farm')
        await page.close();return
    await page.wait_for_timeout(800)
    opacity=await page.locator('#start-screen').evaluate('(e)=>Number(getComputedStyle(e).opacity)')
    check(opacity>.8,'cold first entry keeps status visible instead of blanking screen')
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await page.locator('canvas').wait_for(state='visible',timeout=30000)
    if mode=='lost-response':
        await page.locator('#farm-load-retry').wait_for(state='visible',timeout=30000)
        await page.locator('#farm-load-retry').click()
    await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
    await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
    await page.wait_for_timeout(1200)
    check(len([s for s in saves if s['source']=='initial-farm'])==1,'exactly one initialization despite auth events/retry')
    check(saved is not None and saved['gold']==(917 if mode in ('lost-response','canonical') else 250),'canonical save and gold preserved')
    check(await page.locator('canvas').count()==1,'one initialized scene')
    check(len([r for r in requests if r[1]=='/auth/v1/token'])==(0 if mode=='signup' else 1),'no redundant password login after signup session')
    check(not errors,'no browser errors '+str(errors))
    if mode=='signup':
        check(await page.locator('#farm-tutorial').is_visible(),'first account tutorial shown')
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for mode,w,h in [('signup',1440,900),('canonical',390,844),('lost-response',1280,800),('chunk-failure',390,844)]:
            print('CASE',mode,flush=True)
            await run(browser,mode,w,h)
        await browser.close()
asyncio.run(main())
