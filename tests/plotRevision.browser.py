"""Browser regression: older Realtime farm snapshots cannot undo newer crop actions.

Only localhost Vite with mock.invalid Supabase. Each host/guest run has isolated
fake inventory, a co-op farm, and a mocked Realtime socket. No live services.
"""
import asyncio,base64,copy,json,os,time
from urllib.parse import urlparse
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect

base_url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4199/')
assert urlparse(base_url).hostname in ('localhost','127.0.0.1')
uid='11111111-1111-4111-8111-111111111111'
friend='22222222-2222-4222-8222-222222222222'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'player@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def base(plots,owner=uid):
    return {'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':0},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':plots,'houseLevel':1,'activeTool':'hoe','adminRevision':0,'plotRevision':10,'selectedSeedId':'turnip-lv1','hoeId':'stone','hoeInventory':['stone'],'hoeCharges':{'stone':25,'iron':0,'diamond':0},'hoeUses':25,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
def plot(col,planted=False,watered=False,owner=uid):
    past=int(time.time()*1000)-3600000
    return {'col':col,'row':10,'tilled':True,'tilledBy':owner,'plantedBy':owner if planted else None,'plantedAt':past if planted else None,'wateredAt':past if watered else None,'cropId':'turnip' if planted else None,'cropLevel':1 if planted else None}
def center(col):return ((col+10)*32+16,(10+3)*32+16)

async def run_case(browser,guest,west=False):
    col_of=lambda c: {6:-8,7:-7,8:-6,9:-4,11:-3}[c] if west else c
    logical_plot=lambda col,*args:plot(col_of(col),*args)
    if west:click_center=lambda col:((10+5)*32+16,(col_of(col)+35)*32+16)
    else:click_center=center
    mode=('guest' if guest else 'host')+('-west' if west else '-east')
    owner=friend if guest else uid
    own=base([] if guest else [logical_plot(7,True,True)])
    map_state=base([logical_plot(7,True,True)]) if guest else own
    if west:
        own['player']={'x':656,'y':880}
        map_state['player']={'x':656,'y':880}
    if guest:map_state['plotRevision']=71 # room revisions must never compare to own 10
    calls=[];saves=[];sockets={};errors=[];failures=[]
    page=await browser.new_page(viewport={'width':1280,'height':800})
    def check(cond,label,hard=False):
        msg=mode+': '+label
        print(('PASS: ' if cond else 'FAIL: ')+msg,flush=True)
        if not cond:
            failures.append(msg)
            if hard:raise AssertionError(msg)
    def revision():
        map_state['plotRevision']+=1
        map_state['saveSource']='coop'
    async def http(route):
        nonlocal own,map_state
        method=route.request.method;url=route.request.url;path=url.split('mock.invalid')[-1].split('?')[0]
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        result=None
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        if path=='/auth/v1/token':result=session
        elif path=='/auth/v1/user':result=user
        elif path=='/rest/v1/profiles':
            if 'in.' in url:result=[{'id':friend,'username':'friend'}]
            elif friend in url:result={'id':friend,'username':'friend'}
            else:result={'is_admin':False,'username':'tester'}
        elif path=='/rest/v1/farms':result={'snapshot':copy.deepcopy(map_state if guest and friend in url else own)}
        elif path=='/rest/v1/farm_removed_accounts':result=None
        elif path=='/rest/v1/coop_rooms':result=[{'owner_id':friend}] if 'in.' in url else (None if guest else {'owner_id':uid})
        elif path=='/rest/v1/friend_requests':result=[] if 'pending' in url else [{'id':'33333333-3333-4333-8333-333333333333','sender_id':uid,'recipient_id':friend,'status':'accepted'}]
        elif path=='/rest/v1/rpc/save_game_farm':
            incoming=json.loads(route.request.post_data)['state'];saves.append(copy.deepcopy(incoming))
            if incoming.get('adminRevision',0)!=own.get('adminRevision',0):
                return await route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Admin update pending','code':'P0001'}))
            incoming['plots']=copy.deepcopy(own['plots']);incoming['plotRevision']=own['plotRevision']
            if 'harvestRevision' in own:incoming['harvestRevision']=own['harvestRevision']
            if guest:own=incoming
            else:own=incoming;map_state=own
            result=copy.deepcopy(own)
        elif path=='/rest/v1/rpc/farm_plot_quota':result={'limit':18,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/coop_act':
            a=json.loads(route.request.post_data);tool=a['action'];calls.append(tool)
            assert a['target']==owner and a['tile_col'] in (col_of(6),col_of(8)) and a['tile_row']==10,a
            if tool=='hoe':
                map_state['plots'].append(plot(a['tile_col']));own['hoeCharges']['stone']-=1;own['hoeUses']-=1
            elif tool=='seed':
                p=next(p for p in map_state['plots'] if p['col']==col_of(6))
                p.update({'plantedAt':int(time.time()*1000),'cropId':'turnip','cropLevel':1,'plantedBy':uid})
                own['seedInventory']['turnip-lv1']-=1;own['seeds']-=1
            else:raise AssertionError(tool)
            revision()
            result={'actor':copy.deepcopy(own),'plots':copy.deepcopy(map_state['plots']),'plotRevision':map_state['plotRevision'],'quota':{'limit':18,'otherTilled':0,'otherPlanted':0}}
            if a['tile_col']==col_of(8):
                # Another player changes the room AFTER the successful local
                # transaction, but its Realtime event outruns the old RPC reply.
                map_state['plots'].append(logical_plot(11,True,False,friend))
                revision()
                await emit(map_state)
        elif path=='/rest/v1/rpc/coop_water_batch':
            a=json.loads(route.request.post_data);calls.append('water')
            assert a['target']==owner and len(a['p_tiles'])==1
            intent=a['p_tiles'][0];p=next(p for p in map_state['plots'] if p['col']==intent['col'])
            p['wateredAt']=int(time.time()*1000);p['growthRate']=1;revision()
            result={'plots':copy.deepcopy(map_state['plots']),'plotRevision':map_state['plotRevision'],'watered':[intent],'skipped':[]}
        elif path=='/rest/v1/rpc/coop_harvest_batch':
            a=json.loads(route.request.post_data);calls.append('harvest')
            assert a['target']==owner and len(a['p_tiles'])==1 and a['p_tiles'][0]['col']==col_of(7)
            map_state['plots']=[p for p in map_state['plots'] if p['col']!=col_of(7)]
            own['harvestInventory']['turnip']+=2;own['turnips']+=2
            own['adminRevision']+=1;own['harvestRevision']=own['adminRevision']
            revision()
            own['saveSource']='coop-harvest'
            result={'actor':copy.deepcopy(own),'plots':copy.deepcopy(map_state['plots']),'plotRevision':map_state['plotRevision'],'harvested':[dict(a['p_tiles'][0],quantity=2,credited=True)],'skipped':[]}
        elif path=='/rest/v1/rpc/coop_growth_percent':result=20
        elif path=='/rest/v1/rpc/farm_is_staff':result=False
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':result={'status':'complete','awards':[]}
        elif path=='/rest/v1/farm_characters':result={'selected':'gardener-man','unlocked':['gardener-man']}
        elif path.startswith('/rest/v1/rpc/'):result=None
        elif path.startswith('/rest/v1/'):result=[]
        else:raise AssertionError(path)
        await route.fulfill(status=200,headers=headers,body=json.dumps(result))
    await page.route('https://mock.invalid/**',http)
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
                if topic.startswith('realtime:coop-'):socket.send(json.dumps([join,None,topic,'presence_state',{}]))
            elif event in ('heartbeat','phx_leave','presence','broadcast'):
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
        socket.on_message(incoming)
    await page.route_web_socket('wss://mock.invalid/**',ws)
    page.on('pageerror',lambda e:errors.append(str(e)))
    await page.goto(base_url)
    await page.locator('#gate-username').fill('testplayer');await page.locator('#gate-password').fill('fakepass123')
    await page.locator('#login-submit').click()
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
    await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
    await expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
    if guest:
        await aclick_farm_menu(page,'account')
        await page.locator('.account-tabs [data-tab=friends]').click()
        await page.locator('#friend-list [data-action=visit-friend]').click()
        await expect(page.locator('#coop-location-name')).to_contain_text('friend',timeout=15000)
    topic='realtime:coop-'+owner if guest else 'realtime:softfarm-'+uid
    for _ in range(120):
        if topic in sockets and sockets[topic][2]:break
        await page.wait_for_timeout(50)
    check(topic in sockets and bool(sockets[topic][2]),'farm Realtime subscription connected',hard=True)
    # The scene camera eases to the restored player coordinates. Wait for
    # that animation before using screen-to-world click positions.
    await page.wait_for_timeout(1600)
    await page.evaluate("""async()=>{const src=performance.getEntriesByType('resource').find(e=>e.name.includes('/phaser.js'));const Phaser=(await import(src.name)).default;const proto=Phaser.GameObjects.Sprite.prototype,original=proto.setFrame;proto.setFrame=function(frame,...args){if(this.scene?.plotViews)window.plotTestScene=this.scene;return original.call(this,frame,...args)}}""")
    await page.wait_for_function('!!window.plotTestScene',timeout=10000)
    cx,cy,zoom=await page.evaluate("()=>{const c=window.plotTestScene.cameras.main;return [c.worldView.x,c.worldView.y,c.zoom]}")
    import_points=await page.evaluate("""async(ids)=>{const {plotPoint}=await import("/src/world/gardenLayout.ts");return Object.fromEntries(ids.map(c=>[c,plotPoint(c,10)]))}""",[col_of(c) for c in (6,7,8,9,11)])
    click_center=lambda col:((import_points[str(col_of(col))]["x"]-cx)*zoom,(import_points[str(col_of(col))]["y"]-cy)*zoom)

    async def emit(snap):
        socket,join,changes=sockets[topic]
        sub=next(i+1 for i,c in enumerate(changes) if c.get('table')=='farms')
        snap=copy.deepcopy(snap);snap['saveSource']='coop'
        data={'schema':'public','table':'farms','commit_timestamp':'2026-12-27T12:00:00Z','type':'UPDATE','errors':None,'columns':[{'name':'snapshot','type':'jsonb'},{'name':'owner_id','type':'uuid'}],'record':{'snapshot':snap,'owner_id':owner},'old_record':{'owner_id':owner}}
        socket.send(json.dumps([join,None,topic,'postgres_changes',{'ids':[sub],'data':data}]))
        await page.wait_for_timeout(300) # deliver WS and redraw, not waiting for RPC

    async def hud():return await page.locator('#plot-quota').inner_text()
    async def tooltip(col):
        x,y=click_center(col)
        await page.mouse.move(x-40,y-25);await page.mouse.move(x,y)
        await page.wait_for_timeout(80)
        t=page.locator('#crop-tooltip')
        return await t.inner_text() if await t.is_visible() else ''
    async def verify(tool):
        if tool=='hoe':return 'พรวน 2/18' in await hud()
        if tool=='seed':return 'ปลูก 2/18' in await hud() and 'ยังไม่รดน้ำ' in await tooltip(6)
        if tool=='water':return 'โตใน' in await tooltip(6)
        if tool=='harvest':return 'ปลูก 1/18' in await hud() and not await tooltip(7)
        return False
    for tool,key,col in [('hoe','1',6),('seed','2',6),('water','3',6),('harvest','4',7)]:
        await page.keyboard.press(key)
        await expect(page.locator('[data-tool='+tool+']')).to_have_attribute('aria-pressed','true')
        old=copy.deepcopy(map_state)
        await page.mouse.click(*click_center(col))
        for _ in range(180):
            if tool in calls and await verify(tool):break
            await page.wait_for_timeout(50)
        check(await verify(tool),tool+' server-authoritative change visible',hard=True)
        # Replay an authentic but older snapshot after the newer response.
        await emit(old)
        check(await verify(tool),tool+' did not roll back from stale Realtime event')
        # On the pre-fix build restore correct state to expose later failures.
        await emit(map_state)
        check(await verify(tool),tool+' recovers/accepts current state',hard=True)
    # Show an independent later server update still gets through. Its new
    # crop belongs to the other player, so our own quota and inventory stay put.
    old=copy.deepcopy(map_state)
    map_state['plots'].append(logical_plot(9,True,False,friend))
    revision()
    await emit(map_state)
    check('ยังไม่รดน้ำ' in await tooltip(9),'strictly newer independent map update is visible',hard=True)
    await emit(old)
    check('ยังไม่รดน้ำ' in await tooltip(9),'older event cannot hide newly received remote crop')
    await emit(map_state)
    check('ยังไม่รดน้ำ' in await tooltip(9),'duplicate same-revision event retains correct crop')
    await page.keyboard.press('1')
    await page.mouse.click(*click_center(8))
    for _ in range(180):
        if len(calls)==5 and 'พรวน 2/18' in await hud():break
        await page.wait_for_timeout(50)
    # Do not inspect while the authority request is still waiting for its own reply.
    await expect(page.locator('.farm-info span').first).to_contain_text('ทำรายการแล้ว',timeout=10000)
    check('ยังไม่รดน้ำ' in await tooltip(11),'newer Realtime update survives late older RPC result')
    check(own['seedInventory']['turnip-lv1']==3 and own['hoeCharges']['stone']==23 and own['harvestInventory']['turnip']==2,'exact inventory changes, no duplicate reward or consumption')
    check(calls==['hoe','seed','water','harvest','hoe'],'exactly one RPC per action')
    check(not await page.locator('#farm-load-status').is_visible(),'no conflict/reload overlay')
    check(not errors,'no browser errors '+str(errors))
    os.makedirs('work/garden-layout-screens',exist_ok=True)
    await page.screenshot(path='work/garden-layout-screens/'+mode+'.png')
    await page.close()
    return failures

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        failures=[]
        for guest in ({'host':(False,),'guest':(True,)}.get(os.environ.get('PLOT_TEST_MODE'),(False,True))):
            try:
                for west in (False,True):failures.extend(await run_case(browser,guest,west))
            except Exception as e:failures.append(str(e));print('CASE ERROR:',repr(e),flush=True)
        await browser.close()
        assert not failures,failures
asyncio.run(main())
