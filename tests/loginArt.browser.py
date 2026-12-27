"""Actual login/signup screen, golden-hour art and keyboard accessibility.
Local mock.invalid-configured app only. No real sign-in or register.
"""
import asyncio,base64,copy,json,os,time
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright,expect
url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4219/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'mock-only','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
initial={'version':1,'gold':300,'level':1,'exp':0,'seeds':5,'turnips':2,'seedInventory':{'turnip-lv1':5},'harvestInventory':{'turnip':2},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
def check(cond,msg):
    assert cond,msg
    print('PASS:',msg,flush=True)
async def run(browser,width,height,mode):
    saved=copy.deepcopy(initial);errs=[];requests=[];tokens=0
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<600)
    async def handler(route):
        nonlocal saved,tokens
        req=route.request
        path=urlparse(req.url).path;method=req.method;requests.append((method,path))
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        body=None;status=200
        if path=='/auth/v1/token':
            tokens+=1;await asyncio.sleep(1.2)
            if mode=='login' and tokens==1:
                status=400;body={'code':'invalid_credentials','error':'invalid_grant','error_description':'Invalid login credentials','message':'Invalid login credentials'}
            else:body=session
        elif path=='/auth/v1/signup':
            await asyncio.sleep(.6);body={'user':user,'session':None}
        elif path=='/auth/v1/user':body=user
        elif path=='/rest/v1/profiles':body={'id':uid,'username':'tester','is_admin':False}
        elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
        elif path=='/rest/v1/farm_removed_accounts':body=None
        elif path=='/rest/v1/coop_rooms':body=None
        elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
        elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        await route.fulfill(status=status,headers=headers,body=json.dumps(body))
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
    page.on('pageerror',lambda e:errs.append(str(e)))
    await page.goto(url)
    gate=page.locator('#start-screen');login=page.locator('#login-submit');signup=page.locator('#signup-submit');name=page.locator('#gate-username');password=page.locator('#gate-password');status=page.locator('#login-status')
    await expect(gate).to_be_visible();await expect(login).to_be_enabled();await expect(signup).to_be_enabled()
    await expect(page.locator('.login-scene')).to_be_visible()
    check(await page.locator('.login-scene').evaluate('img=>img.complete&&img.naturalWidth===480'),'local 480px garden background loaded')
    check(await gate.evaluate('el=>el.scrollWidth<=el.clientWidth+2'),'no horizontal scroll '+str(width))
    if width>700: check((await page.locator('.login-landscape').bounding_box())['width']>=width-2,'desktop garden spans the entire viewport')
    check(await page.locator('.login-flight').evaluate('el=>getComputedStyle(el).pointerEvents==="none"'),'decorative birds never intercept clicks')
    out=Path(os.environ.get('LOGIN_ART_SCREENSHOTS','login-art-screenshots'));out.mkdir(exist_ok=True,parents=True)
    await page.screenshot(path=str(out/f'login-{width}.png'))
    await page.emulate_media(reduced_motion='reduce')
    check(await page.locator('.login-bird-one').evaluate('el=>getComputedStyle(el).animationName==="none"&&getComputedStyle(el).display==="none"'),'reduced motion hides flying birds and disables motion')
    check(await page.locator('.login-pollen-one').evaluate('el=>getComputedStyle(el).animationName==="none"'),'reduced motion disables particles')
    await page.emulate_media(reduced_motion='no-preference')
    # Native form validation and keyboard traversal are unmodified.
    await login.click();check(tokens==0,'empty fields do not send sign-in')
    await name.focus();await page.keyboard.press('Tab');await expect(password).to_be_focused()
    await page.keyboard.press('Tab');await expect(login).to_be_focused()
    await page.keyboard.press('Tab');await expect(signup).to_be_focused()
    if mode=='short':
        await signup.scroll_into_view_if_needed();await expect(signup).to_be_visible()
        await page.screenshot(path=str(out/f'login-{width}-scrolled.png'))
        check(await gate.evaluate('el=>el.scrollHeight>el.clientHeight'),'short viewport scrolls to every control')
        await page.close();return
    await name.fill('tester');await password.fill('mockpass123')
    if mode=='login':
        await password.press('Enter')
        await expect(login).to_be_disabled();await expect(signup).to_be_disabled()
        await expect(status).to_be_visible();await page.screenshot(path=str(out/f'login-{width}-busy.png'))
        await expect(status).to_contain_text('Invalid login credentials',timeout=15000)
        await expect(login).to_be_enabled();await expect(signup).to_be_enabled()
        check(tokens==1,'error shown and both controls recover after one request')
        await page.screenshot(path=str(out/f'login-{width}-error.png'))
        await login.click();await expect(login).to_be_disabled()
    else:
        await signup.click();await expect(login).to_be_disabled();await expect(signup).to_be_disabled()
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await gate.wait_for(state='hidden',timeout=30000)
    await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
    check(tokens==(2 if mode=='login' else 1),'actual mock '+mode+' reaches game once')
    if mode=='signup':check(sum(path=='/auth/v1/signup' for _,path in requests)==1,'one register request with original button')
    check(not errs,'no browser errors '+str(errs))
    await page.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        await run(b,1440,900,'login')
        await run(b,390,844,'signup')
        await run(b,320,568,'short')
        await b.close()
asyncio.run(main())
