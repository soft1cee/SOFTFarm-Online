"""Local mock-only factory and ranking menu regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/networkOptimization.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,json,os,time,copy
from urllib.parse import urlparse
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.sync_api import sync_playwright,expect
base_url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4174/')
assert urlparse(base_url).hostname in ('127.0.0.1','localhost')
uid='11111111-1111-4111-8111-111111111111'
friend='22222222-2222-4222-8222-222222222222'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'player@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
original={'version':1,'gold':100000,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
    for width,height in [(1366,900),(390,844)]:
        hosting=True
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,is_mobile=width<500)
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=dict(original); room_open=hosting
        saved.update(houseLevel=3,resetToken='r1',adminRevision=0,animalZoneUnlocked=True,animalZonesUnlocked={'chicken':True,'pig':False,'cow':False},harvestInventory={'turnip':4,'potato':14,'carrot':5,'chicken-feed':1,'cow-feed':2},turnips=4,queue=[{'item':'cow-feed','startedAt':1000,'durationMs':45000}])
        def handler(route):
            global saved,room_open
            req=route.request; method=req.method;url=req.url;path=url.split('mock.invalid')[-1].split('?')[0]
            reqs.append((method,path,req.post_data))
            headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
            body=None
            if method=='OPTIONS':return route.fulfill(status=204,headers=headers)
            if path=='/auth/v1/token':body=session
            elif path=='/auth/v1/user':body=user
            elif path=='/auth/v1/logout':return route.fulfill(status=204,headers=headers)
            elif path=='/rest/v1/profiles':
                body=[{'id':friend,'username':'friend'}] if 'in.' in url else {'is_admin':False,'username':'tester'}
            elif path=='/rest/v1/farms':body={'snapshot':original if friend in url else saved}
            elif path=='/rest/v1/farm_removed_accounts':body=None
            elif path=='/rest/v1/coop_rooms':
                if method=='GET':body=[{'owner_id':friend}] if 'in.' in url else ({'owner_id':uid} if room_open else None)
                elif method=='POST':room_open=True
                elif method=='DELETE':room_open=False
            elif path=='/rest/v1/rpc/save_game_farm':
                marker=saved.get('bulkPurchaseRevision')
                saved=json.loads(req.post_data)['state']
                if marker is not None:saved['bulkPurchaseRevision']=marker
            elif path=='/rest/v1/rpc/farm_purchase_animal_pen':
                args=json.loads(req.post_data);kind=args['p_kind']
                assert args['p_reset_token']=='r1' and kind in ('pig','cow')
                saved['gold']-={'pig':20000,'cow':50000}[kind]
                saved['animalZonesUnlocked'][kind]=True
                saved['adminRevision']+=1;saved['saveSource']='admin-pen';body=copy.deepcopy(saved)
            elif path=='/rest/v1/rpc/farm_buy_bulk':
                args=json.loads(req.post_data);key=args['p_item'];quantity=args['p_quantity']
                assert args['p_revision']==saved.get('adminRevision',0)
                saved['gold']-=quantity*args['p_unit_price'];saved['seedInventory'][key]=saved['seedInventory'].get(key,0)+quantity
                saved['adminRevision']=saved.get('adminRevision',0)+1
                saved['bulkPurchaseRevision']=saved.get('bulkPurchaseRevision',0)+1
                saved['saveSource']='bulk-purchase';body=saved
            elif path=='/rest/v1/animal_settings':
                body=[{'animal_id':i,'price':100,'production_minutes':.5,'sell_price':25,'feed_crop_cost':cost} for i,cost in [('chicken',7),('pig',5),('cow',6)]]
            elif path=='/rest/v1/rpc/farm_asset_leaderboard':
                body=[{'username':name,'gold':total-8000,'crop_value':2000,'house_value':5000,'pen_value':1000,'total':total} for name,total in [('farmer1',999999),('tester',500000),('farmer3',400000),('farmer4',300000),('long_username_1234',123456)]]
            elif path=='/rest/v1/rpc/coop_growth_percent':body=20
            elif path=='/rest/v1/rpc/farm_is_staff':body=False
            elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
            elif path=='/rest/v1/friend_requests':body=[] if 'pending' in url else [{'id':'33333333-3333-4333-8333-333333333333','sender_id':uid,'recipient_id':friend,'status':'accepted'}]
            elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
            elif path=='/rest/v1/rpc/coop_touch' or path=='/rest/v1/rpc/coop_join':body=None
            elif path.startswith('/rest/v1/rpc/'):body=None
            elif path.startswith('/rest/v1/'):body=[]
            else:print('unhandled',path,method)
            route.fulfill(status=200,headers=headers,body=json.dumps(body))
        page.route('https://mock.invalid/**',handler)
        def ws(socket):
            def incoming(raw):
                if isinstance(raw,bytes):return
                try:d=json.loads(raw)
                except (ValueError,TypeError):return
                if not isinstance(d,list):return
                join,ref,topic,event,payload=d
                if event=='phx_join':
                    changes=payload.get('config',{}).get('postgres_changes',[])
                    subscriptions.append((topic,changes))
                    sockets[topic]=(socket,join,changes)
                    socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
                    if topic.startswith('realtime:coop-'):
                        socket.send(json.dumps([join,None,topic,'presence_state',{}]))
                elif event in ('heartbeat','phx_leave','presence','broadcast'):
                    socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
            socket.on_message(incoming)
        page.route_web_socket('wss://mock.invalid/**',ws)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base_url)
        page.locator('#gate-username').fill('testplayer');page.locator('#gate-password').fill('fakepass123')
        page.locator('#login-submit').click()
        page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        page.locator('#start-screen').wait_for(state='hidden')
        expect(page.locator('#header-level')).to_contain_text('100000',timeout=15000)
        check('100000' in page.locator('#header-level').inner_text(),'saved farm gold restored correctly')
        page.wait_for_timeout(1800)
        os.makedirs('work/factory-screens',exist_ok=True)
        # Factory opens from the actual menu. Dynamic values come from existing animal settings.
        click_farm_menu(page,'factory')
        panel=page.locator('#shop-panel[data-mode=factory]')
        expect(panel).to_be_visible()
        expect(panel.locator('.factory-overview-count')).to_contain_text('1 / 1')
        expect(panel.locator('[data-factory-recipe=chicken]')).to_contain_text('7 ชิ้น')
        expect(panel.locator('[data-factory-input=chicken]')).to_contain_text('14 ชิ้น')
        expect(panel.locator('[data-factory-output=chicken]')).to_contain_text('1 ถุง')
        expect(panel.locator('[data-factory-recipe]')).to_have_count(1)
        expect(panel.locator('[data-factory-recipe=pig]')).to_have_count(0)
        expect(panel.locator('[data-factory-recipe=cow]')).to_have_count(0)
        check(panel.locator('[data-make-feed]').count()==1,'only unlocked chicken recipe shown')
        page.screenshot(path=f'work/factory-screens/factory-{width}.png')
        # Produce chicken twice and pig once, verify exact local counters and final saved inventory.
        reads_before=len([1 for _,path,_ in reqs if path=='/rest/v1/animal_settings'])
        for expected_input,expected_output in [(7,2),(0,3)]:
            panel.locator('[data-make-feed=chicken]').click()
            expect(panel.locator('[data-factory-input=chicken]')).to_contain_text(str(expected_input)+' ชิ้น')
            expect(panel.locator('[data-factory-output=chicken]')).to_contain_text(str(expected_output)+' ถุง')
        check(panel.locator('[data-make-feed=chicken]').is_disabled(),'exact stock exhausted, button disabled')
        expect(panel.locator('.factory-overview-count')).to_contain_text('0 / 1')
        page.wait_for_timeout(1500)
        check(saved['harvestInventory']['carrot']==5 and saved['harvestInventory']['cow-feed']==2,'locked recipes leave stock unchanged')
        check(saved['queue']==[{'item':'cow-feed','startedAt':1000,'durationMs':45000}],'legacy queue preserved unchanged')
        page.locator('#shop-close').click()
        click_farm_menu(page,'shop');page.locator('[data-shop-tab=animals]').click()
        page.locator('[data-unlock-zone=pig]').click()
        expect(page.locator('[data-buy-animal=pig]')).to_be_visible(timeout=10000)
        page.locator('#shop-close').click();click_farm_menu(page,'factory')
        expect(panel.locator('[data-factory-recipe]')).to_have_count(2)
        expect(panel.locator('[data-factory-recipe=pig]')).to_be_visible()
        expect(panel.locator('[data-factory-recipe=cow]')).to_have_count(0)
        expect(panel.locator('.factory-overview-count')).to_contain_text('1 / 2')
        page.screenshot(path=f'work/factory-screens/factory-two-{width}.png')
        panel.locator('[data-make-feed=pig]').click()
        expect(panel.locator('[data-factory-input=pig]')).to_contain_text('0 ชิ้น')
        expect(panel.locator('[data-factory-output=pig]')).to_contain_text('1 ถุง')
        expect(panel.locator('.factory-overview-count')).to_contain_text('0 / 2')
        page.wait_for_timeout(1800)
        check(saved['harvestInventory']['potato']==0 and saved['harvestInventory']['chicken-feed']==3,'two chicken production actions exact saved quantities')
        check(saved['harvestInventory']['carrot']==0 and saved['harvestInventory']['pig-feed']==1,'pig recipe unchanged and saved')
        check(saved['harvestInventory']['turnip']==4 and saved['gold']==80000 and saved['seedInventory']=={'turnip-lv1':4},'insufficient input, gold and seed inventory unchanged')
        check(len([1 for _,path,_ in reqs if path=='/rest/v1/animal_settings'])==reads_before,'no extra settings request during factory actions')
        page.screenshot(path=f'work/factory-screens/factory-empty-{width}.png')
        page.locator('#shop-close').click()
        click_farm_menu(page,'shop');page.locator('[data-shop-tab=animals]').click()
        page.locator('[data-unlock-zone=cow]').click()
        expect(page.locator('[data-buy-animal=cow]')).to_be_visible(timeout=10000)
        page.locator('#shop-close').click();click_farm_menu(page,'factory')
        expect(panel.locator('[data-factory-recipe]')).to_have_count(3)
        expect(panel.locator('.factory-overview-count')).to_contain_text('0 / 3')
        expect(panel.locator('[data-make-feed=cow]')).to_be_disabled()
        check(saved['gold']==30000 and saved['harvestInventory']['cow-feed']==2,'cow unlock retains legacy inventory and exact purchase cost')
        page.screenshot(path=f'work/factory-screens/factory-three-{width}.png')
        page.locator('#shop-close').click()
        # Existing rank list API/refresh behavior remains untouched.
        click_farm_menu(page,'leaderboard')
        ranks=page.locator('.farm-rank-list')
        expect(ranks.locator('li')).to_have_count(5)
        expect(ranks.locator('li').nth(0)).to_contain_text('999,999')
        expect(ranks.locator('li').nth(1)).to_contain_text('500,000')
        expect(ranks.locator('li').nth(1)).to_contain_text('คุณ')
        check(ranks.locator('li').nth(0).get_attribute('data-rank')=='1' and ranks.locator('.rank-self').count()==1,'rank order/known own username marker correct')
        page.screenshot(path=f'work/factory-screens/ranks-{width}.png')
        page.locator('#shop-close').click()
        page.wait_for_timeout(800)
        requests_before=len([1 for _,path,_ in reqs if path.endswith('/farm_asset_leaderboard')])
        page.wait_for_timeout(5300)
        check(len([1 for _,path,_ in reqs if path.endswith('/farm_asset_leaderboard')])==requests_before,'ranking polling stops on close, unchanged cadence')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
