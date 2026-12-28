"""Local mock-only shop, market and inventory visual and transaction regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/commerceRedesign.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,copy,json,os,time
from pathlib import Path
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
original={'version':1,'gold':60000,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4,'potato-lv2':8,'carrot-lv5':3},'harvestInventory':{'turnip':3,'potato':8,'egg':4,'fish-carp':2,'fishing-bait':6,'wing01':1,'santa-hat':1,'shop-coupon':1},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':2,'resetToken':'r1','adminRevision':3,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
    for mode in ['desktop','mobile']:
        page=browser.new_page(viewport={'width':1440,'height':900} if mode=='desktop' else {'width':390,'height':844}, has_touch=mode=='mobile')
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=copy.deepcopy(original); room_open=False; charges=0

        receipts={}
        def handler(route):
            global saved,room_open,charges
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
                if method=='GET':body={'owner_id':uid} if room_open else None
                elif method=='POST':room_open=True
                elif method=='DELETE':room_open=False
            elif path=='/rest/v1/rpc/save_game_farm':
                incoming=json.loads(req.post_data)['state']
                if incoming.get('adminRevision',0)!=saved['adminRevision']:
                    return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Admin update pending','code':'P0001'}))
                if incoming.get('animalZonesUnlocked')!=saved['animalZonesUnlocked']:
                    return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Pen state changed. Refresh game.','code':'P0001'}))
                timestamp=saved.get('animalPenPurchasedAt')
                marker=saved.get('bulkPurchaseRevision')
                saved=incoming
                if marker is not None:saved['bulkPurchaseRevision']=marker
                if timestamp:saved['animalPenPurchasedAt']=timestamp
            elif path=='/rest/v1/farm_upgrade_settings':body=[{'key':'fishing-bait','price':7},{'key':'wooden-rod','price':200},{'key':'fish-carp','price':10}]
            elif path=='/rest/v1/rpc/farm_buy_bulk':
                args=json.loads(req.post_data);request=args['p_request_id']
                assert args['p_reset_token']=='r1' and 1<=args['p_quantity']<=999
                if request in receipts:
                    assert receipts[request]==args
                    body=saved
                else:
                    assert args['p_revision']==saved['adminRevision']
                    key=args['p_item'];price=args['p_unit_price'];quantity=args['p_quantity']
                    inv='seedInventory' if key!='fishing-bait' else 'harvestInventory'
                    assert price==({'turnip-lv1':10,'fishing-bait':7}[key])
                    assert saved['gold']>=price*quantity
                    saved['gold']-=price*quantity;charges+=1
                    saved[inv][key]=saved[inv].get(key,0)+quantity
                    if key=='turnip-lv1':saved['seeds']=saved[inv][key]
                    saved['adminRevision']+=1;saved['bulkPurchaseRevision']=saved.get('bulkPurchaseRevision',0)+1;saved['saveSource']='bulk-purchase'
                    receipts[request]=args
                    if mode=='lost-response' and charges==1:
                        return route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Connection lost after commit','code':'08006'}))
                    if mode=='stale-response':
                        body=dict(saved,resetToken='r0')
                    else:body=saved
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
        page.goto(base_url)
        page.locator('#gate-username').fill('testplayer');page.locator('#gate-password').fill('fakepass123')
        page.locator('#login-submit').click()
        page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        page.locator('#start-screen').wait_for(state='hidden')
        expect(page.locator('#header-level')).to_contain_text(str(0 if mode=='insufficient' else 60000),timeout=15000)
        page.wait_for_timeout(1800)

        out=Path(os.environ.get('COMMERCE_SCREENSHOTS','commerce-screenshots'))
        out.mkdir(exist_ok=True,parents=True)
        panel=page.locator('#shop-panel')
        content=page.locator('#shop-content')
        def layout(name):
            page.wait_for_timeout(200)
            box=panel.bounding_box(); viewport=page.viewport_size
            assert box['x']>=0 and box['y']>=0 and box['x']+box['width']<=viewport['width']+.5 and box['y']+box['height']<=viewport['height']+.5, f'panel bounds {name} {box}'
            assert content.evaluate('(el)=>el.scrollWidth <= el.clientWidth+2'),f'No horizontal scroll {mode} {name}'
            panel.screenshot(path=str(out/f'{mode}-{name}.png'))
            check(True,f'{mode} {name} stays in view without horizontal overflow')
        click_farm_menu(page,'shop')
        page.locator('[data-shop-crop=turnip]').click()
        expect(page.locator('.seed-level')).to_have_count(5)
        expect(page.locator('.commerce-summary .shop-balance b')).to_contain_text('60,000')
        assert page.locator('.commerce-crop-tabs').evaluate('(el)=>el.scrollWidth <= el.clientWidth+2')
        for crop in ['potato','carrot','turnip','tomato','pumpkin']:
            page.locator(f'[data-shop-crop={crop}]').click()
            expect(page.locator('.seed-level')).to_have_count(5)
            for level in range(1,6):
                expect(page.locator(f'[data-buy-seed={crop}-lv{level}]')).to_have_count(1)
        page.locator('[data-shop-crop=turnip]').click();layout('shop-seeds')
        page.locator('[data-buy-seed=turnip-lv1]').click()
        page.locator('#shop-buy-quantity').fill('10')
        expect(page.locator('.market-total')).to_contain_text('100');layout('buy-quantity')
        page.locator('form.market-quantity button[type=submit]').click()
        expect(page.locator('.panel-feedback')).to_be_visible()
        check(saved['gold']==59900 and saved['seedInventory']['turnip-lv1']==14 and charges==1,'confirmed bulk seed transaction preserved')
        expect(page.locator('[data-shop-crop=turnip]')).to_have_attribute('aria-pressed','true')
        page.locator('[data-shop-tab=tools]').click();layout('shop-tools')
        page.locator('[data-buy-bait]').click();page.locator('#shop-buy-quantity').fill('5')
        page.locator('form.market-quantity button[type=submit]').click();expect(page.locator('.panel-feedback')).to_be_visible()
        check(saved['gold']==59865 and saved['harvestInventory']['fishing-bait']==11,'bait transaction preserved')
        page.locator('[data-shop-tab=animals]').click()
        expect(page.locator('[data-unlock-zone=cow]')).to_be_disabled();layout('shop-animals')
        page.locator('#shop-close').click()
        click_farm_menu(page,'market');layout('market')
        expect(page.locator('[data-sell-product=carrot]')).to_be_disabled()
        page.locator('[data-sell-product=turnip]').click()
        page.locator('#market-sell-quantity').fill('2')
        expect(page.locator('.market-total')).to_contain_text('36');layout('sell-quantity')
        page.locator('.market-quantity button[type=submit]').click()
        expect(page.locator('.panel-feedback')).to_be_visible()
        page.wait_for_timeout(1100)
        check(saved['gold']==59901 and saved['harvestInventory']['turnip']==1,'market quantity sale preserves proceeds and stock')
        page.locator('#shop-close').click()
        click_farm_menu(page,'inventory');layout('inventory')
        expect(page.locator('.inventory-card').filter(has_text='Wing01')).to_have_count(1)
        before=len(reqs);wing=page.locator('[data-wing-toggle=wing01]')
        expect(wing).to_have_attribute('aria-pressed','false')
        wing.click();expect(page.locator('[data-wing-toggle=wing01]')).to_have_attribute('aria-pressed','true')
        wing.click();expect(page.locator('[data-wing-toggle=wing01]')).to_have_attribute('aria-pressed','false')
        check(not errors,'no browser JS errors '+str(errors))
        page.close()
    browser.close()
