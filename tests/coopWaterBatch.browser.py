"""Actual game input and watering latency regression, mock API only.
Run against a local Vite server/build with mock.invalid Supabase config.
"""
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
    return {'col':col,'row':row,'tilled':True,'tilledBy':uid,'plantedBy':uid,'plantedAt':int(time.time()*1000)-3600000,'wateredAt':None,'cropId':'turnip','cropLevel':1}
def base(plots):
    return {'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':0},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':plots,'houseLevel':1,'activeTool':'water','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
def check(cond,msg):
    assert cond,msg
    print('PASS:',msg,flush=True)
def center(col,row=10):
    # Legacy IDs 4..7 map into the first two new square beds.
    return ((8+4*((col-4)//3)+(col-4)%3)*32+16,(15+row-10)*32+16)
async def run_case(browser,mode):
    host=mode!='solo-water'
    touch=mode=='coop-touch'
    saved=base([plot(6),plot(7),plot(7,11)] if not host else [plot(c) for c in [4,5,6,7]])
    if touch:saved['player']={'x':336,'y':640} # visible near the remapped crops, above the mobile controls
    calls=[];responses=[];errors=[];save_calls=[];batch_commits=0
    page=await browser.new_page(viewport={'width':390,'height':844} if touch else {'width':1280,'height':800},has_touch=touch)
    # Local dev-server only: actual camera measurements.
    async def expose(route):
        response=await route.fetch()
        await route.fulfill(response=response,body=(await response.text())+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
    await page.route('**/src/startGame.ts*',expose)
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
            raise AssertionError('watering incorrectly used legacy single-plant RPC')
        elif path=='/rest/v1/rpc/coop_water_batch':
            a=json.loads(req.post_data);calls.append(copy.deepcopy(a['p_tiles']))
            assert a['target']==uid and a['p_reset_token'] is None
            await asyncio.sleep(1.3)
            watered=[];skipped=[]
            for item in a['p_tiles']:
                for p in saved['plots']:
                    if (p['col'],p['row'],p['plantedAt'])==(item['col'],item['row'],item['plantedAt']) and p['wateredAt'] is None:
                        p['wateredAt']=int(time.time()*1000);p['growthRate']=1.2
                        watered.append(item);break
                else:skipped.append({**item,'reason':'already_watered'})
            if watered: batch_commits+=1
            body={'plots':copy.deepcopy(saved['plots']),'watered':watered,'skipped':skipped}
            responses.append(time.monotonic())
            if mode=='lost-response' and len(calls)==1:
                return await route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Response lost after commit','code':'08006'}))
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
    async def screen(col,row=10):
        x,y=await page.evaluate("async([col,row])=>{const s=window.testFarm(),c=s.cameras.main,{plotPoint}=await import('/src/world/gardenLayout.ts'),p=plotPoint(col,row);return [(p.x-c.worldView.x)*c.zoom,(p.y-c.worldView.y)*c.zoom]}",[col,row])
        if touch:check(await page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.tagName==='CANVAS'",[x,y]),'mobile plot '+str((col,row))+' is visible and unobstructed')
        return x,y
    if mode=='solo-water':
        for col,row in [(6,10),(7,10),(7,11)]:await page.mouse.click(*await screen(col,row))
        await page.wait_for_timeout(1600)
        check(all(p['wateredAt'] is not None for p in saved['plots']),'solo watering saved all 3 crops')
        check(not calls,'solo watering uses no batch RPC')
    else:
        start=time.monotonic()
        x,y=await screen(4)
        await page.mouse.move(x,y)
        await page.mouse.click(x,y)
        await expect(page.locator('#crop-tooltip')).to_contain_text('กำลังยืนยัน',timeout=800)
        check(not responses,'local pending watering visible before mock server reply')
        for col in [4,5,6,7]:
            x,y=await screen(col)
            if touch:await page.touchscreen.tap(x,y)
            else:await page.mouse.click(x,y)
            await asyncio.sleep(.025)
        await page.wait_for_timeout(6400 if mode=='lost-response' else 3800)
        check(all(p['wateredAt'] is not None for p in saved['plots']),'all 4 crops watered; no dropped click')
        check(batch_commits<4,f'{mode}: {batch_commits} authoritative map writes for 4 crops, {len(calls)} RPCs')
        check(saved['harvestInventory']['turnip']==0 and saved['gold']==999,'inventory and gold unchanged')
        if mode=='lost-response':check(len(calls)>batch_commits,'ambiguous reply retried without double watering')
        check(not await page.locator('#farm-load-status').is_visible(),'no reload/conflict')
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for mode in ['solo-water','coop-mouse','coop-touch','lost-response']:await run_case(browser,mode)
        await browser.close()
asyncio.run(main())
