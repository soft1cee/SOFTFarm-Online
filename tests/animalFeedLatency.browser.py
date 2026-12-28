"""Animal feeding input and persistence regression (local game + mock API only)."""
import asyncio,base64,copy,json,os,time
from playwright.async_api import async_playwright,expect
from urllib.parse import urlparse
base_url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4181/')
assert urlparse(base_url).hostname in ('127.0.0.1','localhost')
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'player@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def plot(col,row=10):
    return {'col':col,'row':row,'tilled':True,'tilledBy':uid,'plantedBy':uid,'plantedAt':int(time.time()*1000)-3600000,'wateredAt':int(time.time()*1000)-3600000,'cropId':'turnip','cropLevel':1}
def base(plots):
    return {'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':0},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':plots,'houseLevel':1,'activeTool':'harvest','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
def check(cond,msg):
    assert cond,msg
    print('PASS:',msg,flush=True)
def center(col,row=10):return ((8+4*((col-4)//3)+(col-4)%3)*32+16,(15+row-10)*32+16)
async def run_case(browser,mode):
    host=mode=='locked-touch'
    touch=host
    saved=base([plot(6)] if host else [])
    saved['activeTool']='harvest' if host else 'feed'
    saved['selectedFeedKind']='chicken'
    saved['houseLevel']=2
    saved['animalZoneUnlocked']=True
    saved['animalZonesUnlocked']['chicken']=True
    saved['harvestInventory']['chicken-feed']=8
    saved['animals']=[{'id':i+1234,'kind':'chicken','fedAt':None,'happy':True} for i in range(4)]
    saved['player']={'x':1776,'y':306}
    calls=[];responses=[];errors=[];save_calls=[];batch_commits=0
    page=await browser.new_page(viewport={'width':1280,'height':720},has_touch=touch)
    async def handler(route):
        nonlocal saved,batch_commits
        req=route.request;method=req.method;url=req.url;path=url.split('mock.invalid')[-1].split('?')[0]
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        body=None
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        if path=='/auth/v1/token':body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/rest/v1/profiles':body={'is_admin':False,'username':'tester'}
        elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
        elif path=='/rest/v1/farm_removed_accounts':body=None
        elif path=='/rest/v1/coop_rooms':body={'owner_id':uid} if host else None
        elif path=='/rest/v1/rpc/save_game_farm':
            incoming=json.loads(req.post_data)['state'];save_calls.append(copy.deepcopy(incoming))
            if incoming.get('adminRevision',0)!=saved['adminRevision']:
                return await route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Admin update pending','code':'P0001'}))
            if host:incoming['plots']=saved['plots']
            if 'harvestRevision' in saved:incoming['harvestRevision']=saved['harvestRevision']
            saved=incoming
        elif path=='/rest/v1/rpc/coop_act':
            raise AssertionError('harvest incorrectly used legacy single-plant RPC')
        elif path=='/rest/v1/rpc/coop_harvest_batch':
            a=json.loads(req.post_data);calls.append(copy.deepcopy(a['p_tiles']))
            assert a['target']==uid and a['p_reset_token'] is None
            # A real asynchronous 400ms delay, allowing more input during the request.
            await asyncio.sleep(1.5)
            harvested=[];skipped=[]
            for item in a['p_tiles']:
                for i,p in enumerate(saved['plots']):
                    if (p['col'],p['row'],p['plantedAt'])==(item['col'],item['row'],item['plantedAt']):
                        saved['plots'].pop(i);saved['harvestInventory']['turnip']=saved['harvestInventory'].get('turnip',0)+2
                        harvested.append({**item,'quantity':2,'credited':True});break
                else:skipped.append({**item,'reason':'stale'})
            if harvested:
                batch_commits+=1;saved['adminRevision']+=1;saved['harvestRevision']=saved['adminRevision']
                saved['saveSource']='coop-harvest';saved['turnips']=saved['harvestInventory']['turnip']
            body={'actor':copy.deepcopy(saved),'plots':copy.deepcopy(saved['plots']),'harvested':harvested,'skipped':skipped}
            responses.append(time.monotonic())
            if mode=='lost-response' and len(calls)==1:
                return await route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Response lost after commit','code':'08006'}))
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':24,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/coop_growth_percent':body=20
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        await route.fulfill(status=200,headers=headers,body=json.dumps(body))
    await page.route('https://mock.invalid/**',handler)
    def ws(socket):
        def incoming(raw):
            if not isinstance(raw,str):return
            try:d=json.loads(raw)
            except: return
            if not isinstance(d,list):return
            join,ref,topic,event,payload=d
            if event=='phx_join':
                changes=payload.get('config',{}).get('postgres_changes',[])
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
                if topic.startswith('realtime:coop-'):socket.send(json.dumps([join,None,topic,'presence_state',{}]))
            elif event in ('heartbeat','phx_leave','presence','broadcast'):
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
        socket.on_message(incoming)
    await page.route_web_socket('wss://mock.invalid/**',ws)
    page.on('pageerror',lambda e:errors.append(str(e)))
    await page.goto(base_url)
    await page.locator('#gate-username').fill('testplayer')
    await page.locator('#gate-password').fill('fakepass123')
    await page.locator('#login-submit').click()
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
    await expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
    await page.wait_for_timeout(2300)
    # Zoom out to .5 over the full 2560x1440 map, independent of player position.
    await page.mouse.move(1100,400)
    await page.mouse.wheel(0,1600)
    await page.wait_for_timeout(700)
    animals=[((47+5+i*2)*32+16,306) for i in range(4)]
    centers=[(x/2,y/2) for x,y in animals]
    before=len(save_calls)
    if host:
        # Start a slow authorized co-op harvest first; feed taps made while it
        # is in flight must be retained rather than silently discarded.
        x,y=center(6)
        await page.touchscreen.tap(x/2,y/2)
        for _ in range(80):
            if calls:break
            await page.wait_for_timeout(50)
        check(bool(calls),'mock server holds harvest RPC open')
        await page.keyboard.press('5')
        await expect(page.locator('[data-tool=feed]')).to_have_attribute('aria-pressed','true')
        for x,y in centers:await page.touchscreen.tap(x,y)
        # A duplicate must not consume a second bag after the first succeeds.
        await page.touchscreen.tap(*centers[0])
        await page.wait_for_timeout(6000)
        check(saved['harvestInventory']['turnip']==2,'pending harvest remains authoritative')
    else:
        # Normal input uses the real desktop drag path. All four local actions
        # occur while the database has not yet confirmed a save.
        await page.mouse.move(*centers[0])
        await page.mouse.down()
        await page.mouse.move(*centers[-1],steps=12)
        await page.mouse.up()
        check('ให้อาหาร' in await page.locator('.farm-info span').first.inner_text(),'local feeding feedback appears immediately')
        check(saved['harvestInventory']['chicken-feed']==8,'UI responds before the save')
        await page.wait_for_timeout(3800)
    check(all(a['fedAt'] is not None for a in saved['animals']),'four animals fed without dropped clicks')
    check(saved['harvestInventory']['chicken-feed']==4,'exactly one bag per animal consumed')
    evidence=len(save_calls)-before
    if not host:check(evidence<=2,'four fast feed actions use at most two snapshot saves')
    await page.wait_for_timeout(3500)
    settled=len(save_calls)
    # Already-fed clicks should not generate a write.
    click=page.touchscreen.tap if touch else page.mouse.click
    await click(*centers[0])
    await click(*centers[0])
    await page.wait_for_timeout(3500)
    check(saved['harvestInventory']['chicken-feed']==4,'duplicate attempts cannot consume extra feed')
    check(len(save_calls)==settled,'failed repeat feed does not write database')
    print('BENCH',mode,{'save_calls_for_four_feeds':evidence,'feed_remaining':saved['harvestInventory']['chicken-feed']},flush=True)
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for mode in ['local','locked-touch']:await run_case(browser,mode)
        await browser.close()
asyncio.run(main())
