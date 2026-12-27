"""Local mock-only global plot quota regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/globalPlotQuota.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,copy,json,os,time
from pathlib import Path
shots=Path(os.environ.get("TUTORIAL_SCREENSHOTS", "tutorial-screenshots")); shots.mkdir(parents=True,exist_ok=True)
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
base_url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4174/')
assert urlparse(base_url).hostname in ('127.0.0.1','localhost')
uid='11111111-1111-4111-8111-111111111111'
friend='22222222-2222-4222-8222-222222222222'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'player@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
original={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':2,'activeTool':'hoe','adminRevision':0}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
    for mode in ["new","existing"]:
        page=browser.new_page(viewport={'width':1280 if mode=='new' else 390,'height':800 if mode=='new' else 844},has_touch=mode=='existing')
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=None if mode=="new" else copy.deepcopy(original); room_open=False
        remote_tilled=0
        remote_planted=0
        if mode=='plant':
            saved['activeTool']='seed';saved['selectedSeedId']='turnip-lv1';saved['plots']=[{'col':6,'row':10,'tilled':True,'tilledBy':uid,'plantedAt':None,'wateredAt':None,'cropId':None,'cropLevel':None},{'col':7,'row':10,'tilled':True,'tilledBy':uid,'plantedAt':None,'wateredAt':None,'cropId':None,'cropLevel':None}]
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
            elif path=='/rest/v1/farms':body={'snapshot':saved} if saved else None
            elif path=='/rest/v1/farm_removed_accounts':body=None
            elif path=='/rest/v1/coop_rooms':
                if method=='GET':body={'owner_id':uid} if room_open else None
                elif method=='POST':room_open=True
                elif method=='DELETE':room_open=False
            elif path=='/rest/v1/rpc/save_game_farm':
                incoming=json.loads(req.post_data)['state']
                if sum(1 for p in incoming['plots'] if p.get('tilled'))+remote_tilled>24 or sum(1 for p in incoming['plots'] if p.get('plantedAt') is not None)+remote_planted>24:
                    return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Plot quota exceeded','code':'P0001'}))
                saved=incoming
            elif path=='/rest/v1/crop_level_settings':body=[{'crop_id':'potato','level':1,'seed_price':28,'sell_price':48,'growth_minutes':0.008,'yield_multiplier':1}]
            elif path=='/rest/v1/rpc/farm_buy_bulk':
                item=json.loads(req.post_data); saved['gold']-=item['p_unit_price']*item['p_quantity']
                saved['seedInventory'][item['p_item']]=saved['seedInventory'].get(item['p_item'],0)+item['p_quantity']
                saved['bulkPurchaseRevision']=saved.get('bulkPurchaseRevision',0)+1; body=copy.deepcopy(saved)
            elif path=='/rest/v1/rpc/farm_plot_quota':
                body={'limit':24,'otherTilled':remote_tilled,'otherPlanted':remote_planted}
            elif path=='/rest/v1/rpc/coop_growth_percent':body=20
            elif path=='/rest/v1/rpc/farm_is_staff':body=False
            elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
            elif path=='/rest/v1/friend_requests':body=[] if 'pending' in url else [{'sender_id':uid,'recipient_id':friend,'status':'accepted'}]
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
        page.add_init_script("const native=Date.now.bind(Date);const diff=Date.UTC(2026,11,27,15,0,0)-native();Date.now=()=>native()+diff;");page.goto(base_url)
        page.locator('#gate-username').fill('testplayer');page.locator('#gate-password').fill('fakepass123')
        page.locator('#login-submit').click()
        page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        page.locator('#start-screen').wait_for(state='hidden')

        tutorial=page.locator('#farm-tutorial')
        def step(i):
            expect(tutorial).to_have_attribute('data-step',str(i))
        def guide(kind):
            expect(tutorial).to_have_attribute('data-target',kind,timeout=10000)
            assert tutorial.evaluate('(e)=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth+2&&r.bottom<=innerHeight+2}'),kind
            if kind in ('hoe','seed','water','harvest'):
                assert tutorial.evaluate('e=>{const r=e.getBoundingClientRect();return [...document.querySelectorAll(".farm-info,.touch-dpad,#farm-chat")].every(x=>{const b=x.getBoundingClientRect();return !x.getClientRects().length||Math.min(r.right,b.right)<=Math.max(r.left,b.left)||Math.min(r.bottom,b.bottom)<=Math.max(r.top,b.top)})}'),kind

        def click_guide_plot():
            page.wait_for_timeout(200)
            ring=page.locator('#tutorial-guide-ring').bounding_box();assert ring
            x=ring['x']+ring['width']/2;y=ring['y']+ring['height']/2
            assert page.evaluate('([x,y])=>document.elementFromPoint(x,y).tagName',[x,y])=='CANVAS'
            page.mouse.click(x,y)
        def shot(n):
            page.wait_for_timeout(250);page.screenshot(path=str(shots/(mode+'-'+n+'.png')))
        if mode=='new':
            expect(tutorial).to_be_visible();step(0)
            expect(page.locator('#header-level')).to_contain_text('250')
            page.wait_for_timeout(1500)
            assert saved['gold']==250 and saved['seedInventory']['potato-lv1']==6
            check(not any('tutorial' in k.lower() for k in saved),'tutorial does not change save format')
            # World plot col16,row10, camera follow initial position, zoom 1.
            guide('hoe');expect(page.locator('[data-tool=hoe]')).to_have_class(__import__('re').compile('tutorial-guide-highlight'))
            shot('01-tool')
            page.keyboard.press('1');guide('plot-hoe');expect(page.locator('#tutorial-guide-ring')).to_be_visible()
            shot('02-plot')
            ring=page.locator('#tutorial-guide-ring').bounding_box()
            assert ring
            x=ring['x']+ring['width']/2;y=ring['y']+ring['height']/2
            click_guide_plot();step(1)
            page.wait_for_timeout(1200)
            assert len(saved['plots'])==1 and saved['hoeCharges']['stone']==24,saved
            page.keyboard.press('2');guide('plot-seed');click_guide_plot();step(2)
            page.keyboard.press('3');guide('plot-water');click_guide_plot();step(3)
            page.wait_for_timeout(1800)
            page.keyboard.press('4');guide('plot-harvest');click_guide_plot();step(4)
            page.wait_for_timeout(1500)
            assert saved['seedInventory']['potato-lv1']==5 and saved['harvestInventory']['potato']==1 and not saved['plots'],saved
            guide('market');shot('03-market-button')
            page.locator('[data-action=market]').click()
            expect(page.locator('#shop-panel #farm-tutorial')).to_be_visible();guide('sell-product')
            shot('04-market-panel')
            page.locator('[data-sell-product=potato]').click()
            guide('sell-confirm');shot('05-sale-confirm')
            page.locator('.market-quantity button[type=submit]').click()
            page.locator('#shop-close').click();step(5)
            expect(page.locator('#header-level')).to_contain_text('298')
            guide('shop')
            page.keyboard.press('b')
            expect(page.locator('#shop-panel #farm-tutorial')).to_be_visible();guide('buy-seed')
            shot('06-shop-panel')
            page.locator('[data-buy-seed=potato-lv1]').click()
            guide('buy-confirm');shot('07-buy-confirm')
            page.locator('.market-quantity button[type=submit]').click()
            page.locator('#shop-close').click();step(6)
            expect(page.locator('#header-level')).to_contain_text('270')
            guide('inventory');page.keyboard.press('t')
            expect(page.locator('#shop-panel #farm-tutorial')).to_be_visible();guide('hoe-durability')
            shot('08-inventory')
            page.locator('#shop-close').click()
            page.locator('#farm-tutorial [data-finish]').click();step(7)
            check(saved['gold']==270 and saved['seedInventory']['potato-lv1']==6,'real farm actions and normal economy')
            page.locator('#farm-tutorial [data-finish]').click()
            expect(tutorial).not_to_be_visible()
        else:
            expect(tutorial).not_to_be_visible()
            check(saved['gold']==999,'existing player not interrupted')
        page.locator('[data-action=account]').click()
        page.locator('#farm-tutorial-open').click()
        expect(tutorial).to_be_visible();step(0)
        page.locator('#farm-tutorial [data-shortcuts]').click()
        expect(page.locator('.tutorial-reference')).to_contain_text('G')
        expect(page.locator('.tutorial-reference')).to_contain_text('T')
        assert tutorial.evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
        page.locator('#farm-tutorial [data-skip]').click();step(1)
        page.locator('#farm-tutorial [data-hide]').click()
        expect(tutorial).not_to_be_visible()
        page.locator('[data-action=account]').click()
        page.locator('#farm-tutorial-open').click();step(1)
        assert saved['gold']==(270 if mode=='new' else 999)
        if mode=='existing':
            guide('seed');shot('01-mobile-tool')
            for _ in range(3):page.locator('#farm-tutorial [data-skip]').click()
            step(4);guide('market');page.locator('[data-action=market]').click()
            guide('sell-product');expect(page.locator('#shop-panel #farm-tutorial')).to_be_visible();shot('02-mobile-market')
            page.locator('[data-sell-product=turnip]').click();guide('sell-confirm');shot('03-mobile-sale-confirm')
            # Do not alter existing mock account economy, only preview.
            page.locator('#shop-close').click();page.locator('#farm-tutorial [data-skip]').click();step(5)
            guide('shop');page.locator('[data-action=shop]').click();guide('buy-seed');shot('04-mobile-shop')
            page.locator('[data-buy-seed=potato-lv1]').click();guide('buy-confirm');shot('05-mobile-buy-confirm')
            page.locator('#shop-close').click();page.locator('#farm-tutorial [data-skip]').click();step(6)
            guide('inventory');page.locator('[data-action=inventory]').click();guide('hoe-durability');shot('06-mobile-inventory')
            page.locator('#shop-close').click()
            page.locator('#farm-tutorial [data-finish]').click();page.locator('#farm-tutorial [data-finish]').click()
            page.locator('[data-action=account]').click();page.locator('#farm-tutorial-open').click();step(0)
            page.locator('#farm-tutorial [data-skip]').click();step(1)
        page.reload();page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        tutorial=page.locator('#farm-tutorial');expect(tutorial).to_be_visible(timeout=15000);step(1)
        check('tutorial:v1:' in page.evaluate('JSON.stringify(localStorage)'),'resume survives reload via account-scoped local storage')
        check(not errors,'no browser errors '+str(errors))
        check(not any('tutorial' in path for _,path,_ in reqs),'no tutorial API requests')
        page.close()
    browser.close()
