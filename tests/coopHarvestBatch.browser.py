"""Actual built game's input and harvest regression, mock API only.
Run against a local Vite server/build with mock.invalid Supabase config.
"""
import asyncio,base64,copy,json,os,re,time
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
def center(col,row=10):
    # Legacy IDs 4..7 map into the first two new square beds.
    return ((8+4*((col-4)//3)+(col-4)%3)*32+16,(15+row-10)*32+16)
async def await_state(page,predicate,timeout_ms=10000):
    deadline=time.monotonic()+timeout_ms/1000
    while not predicate() and time.monotonic()<deadline:
        await page.wait_for_timeout(50)
    return predicate()
async def run_case(browser,mode):
    host=mode!='solo-leaf'
    touch=mode=='coop-touch'
    saved=base([plot(6),plot(7),plot(7,11)] if not host else [plot(c) for c in [4,5,6,7]])
    if touch:saved['player']={'x':336,'y':640} # visible near the remapped crops, above the mobile controls
    calls=[];responses=[];errors=[];save_calls=[];batch_commits=0
    page=await browser.new_page(viewport={'width':390,'height':844} if touch else {'width':1280,'height':800},has_touch=touch)
    marker_qa=os.environ.get('HARVEST_MARKER_QA')=='1'
    # Local dev-server only: actual camera and object measurements.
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
            raise AssertionError('harvest incorrectly used legacy single-plant RPC')
        elif path=='/rest/v1/rpc/coop_harvest_batch':
            a=json.loads(req.post_data);calls.append(copy.deepcopy(a['p_tiles']))
            assert a['target']==uid and a['p_reset_token'] is None
            # Simulate a slow 1s server to test local preview, duplicate input and retries.
            await asyncio.sleep(1.0)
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
    if marker_qa:check(await page.evaluate("window.testFarm().harvestReadyMarkers.size")==len(saved['plots']),'every initial own ready crop has one sparkle')
    if mode=='solo-leaf':
        x,y=await screen(6)
        await page.mouse.move(x,y-19)
        await expect(page.locator('#crop-tooltip')).to_be_visible(timeout=1500)
        await page.mouse.click(x,y-19)
        await await_state(page,lambda:not any(p['col']==6 for p in saved['plots']) and saved['harvestInventory']['turnip']==2)
        check(not any(p['col']==6 for p in saved['plots']) and saved['harvestInventory']['turnip']==2,'upper leaf hit now harvests exactly the intended crop')
        x,y=await screen(7,11)
        await page.mouse.click(x,y-19)
        await await_state(page,lambda:[(p['col'],p['row']) for p in saved['plots']]==[(7,10)])
        check([(p['col'],p['row']) for p in saved['plots']]==[(7,10)],'overlapping leaf selects frontmost crop, not the soil behind')
        await page.mouse.click(*await screen(7,10))
        await await_state(page,lambda:not saved['plots'] and saved['harvestInventory']['turnip']==6)
        check(not saved['plots'] and saved['harvestInventory']['turnip']==6,'ordinary center click and solo save still work')
        check(not calls,'solo harvest never calls Co-op batch endpoint')
    else:
        start=time.monotonic()
        # Four crop intents plus a rapid duplicate of the first one.
        for i,col in enumerate([4,4,5,6,7]):
            x,y=await screen(col)
            if touch:await page.touchscreen.tap(x,y)
            else:await page.mouse.click(x,y)
            if mode=='coop-mouse' and i==0:
                await expect(page.locator('.farm-info span').first).to_contain_text('รอยืนยันผลผลิต',timeout=1000)
                check(not responses and saved['harvestInventory']['turnip']==0,'local harvest preview appears before server response; inventory still authoritative')
                if marker_qa:check(not await page.evaluate("window.testFarm().harvestReadyMarkers.has('4,10')"),'pending Co-op harvest suppresses sparkle before server RPC responds')
            await asyncio.sleep(.03)
            if mode=='coop-touch' and i==2:await asyncio.sleep(.22) # next taps occur while batch pending
        await await_state(page,lambda:not saved['plots'] and saved['harvestInventory']['turnip']==8)
        posted=round((responses[-1]-start)*1000) if responses else None
        check(not saved['plots'] and saved['harvestInventory']['turnip']==8,f'{mode}: every intended crop collected once, duplicate never adds stock')
        await expect(page.locator('.farm-info span').first).to_contain_text(re.compile(r'ผลผลิต \+|ไม่มีพืชพร้อมเก็บ'),timeout=10000)
        check(len(calls)<4,f'{mode}: {len(calls)} batch RPC(s) for four crops')
        print('BENCH',mode,{'batches':len(calls),'commits':batch_commits,'last_response_ms':posted,'mock_rtt_ms':1000},flush=True)
        before_save=len(save_calls)
        await page.keyboard.down('d');await page.wait_for_timeout(400);await page.keyboard.up('d')
        check(await await_state(page,lambda:len(save_calls)>before_save),'movement save received')
        check(saved['harvestInventory']['turnip']==8 and saved['gold']==999 and saved['adminRevision']==batch_commits,'subsequent normal movement save keeps exact inventory and revision')
        check('harvestRevision' in saved and saved['harvestRevision']==batch_commits,'server-origin harvest revision preserved')
        check(not await page.locator('#farm-load-status').is_visible(),'normal harvest does not trigger reload/conflict')
    if marker_qa:check(await page.evaluate("window.testFarm().harvestReadyMarkers.size")==0,'no duplicate sparkle or resurrected marker after harvest confirmation/retry')
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for mode in ['solo-leaf','coop-mouse','coop-touch','lost-response']:await run_case(browser,mode)
        await browser.close()
asyncio.run(main())
