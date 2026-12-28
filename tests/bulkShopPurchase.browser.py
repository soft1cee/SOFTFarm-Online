"""Local mock-only bulk shop purchase regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/bulkShopPurchase.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,copy,json,os,time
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
original={'version':1,'gold':60000,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':2,'resetToken':'r1','adminRevision':3,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
    for mode in ["normal","lost-response","insufficient","stale-response"]:
        page=browser.new_page(viewport={'width':1280,'height':800})
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=copy.deepcopy(original); room_open=False; charges=0
        if mode=='insufficient':saved['gold']=0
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
            elif path=='/rest/v1/farm_upgrade_settings':body=[{'key':'fishing-bait','price':7}]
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

        click_farm_menu(page,'shop')
        page.locator('[data-shop-crop=turnip]').click()
        page.locator('[data-buy-seed=turnip-lv1]').click()
        slider=page.locator('#shop-buy-quantity')
        expect(slider).to_be_visible()
        if mode=='insufficient':
            expect(slider).to_be_disabled()
            expect(page.locator('form.market-quantity button[type=submit]')).to_be_disabled()
            expect(page.locator('.market-total')).to_have_text('เหรียญไม่พอ')
            check(charges==0 and saved['gold']==0,'zero balance disables confirmation')
        else:
            slider.fill('10')
            expect(page.locator('output')).to_have_text('10')
            expect(page.locator('.market-total')).to_contain_text('100')
            page.locator('form.market-quantity button[type=submit]').click()
            if mode=='stale-response':
                expect(page.locator('#farm-load-message')).to_contain_text('โหลดเกมใหม่',timeout=15000)
                check(charges==1 and saved['seedInventory']['turnip-lv1']==14,'stale reset response requires reload and no duplicate debit')
            else:
                expect(page.locator('.panel-feedback')).to_contain_text('เรียบร้อย',timeout=15000)
                check(saved['gold']==59900 and saved['seedInventory']['turnip-lv1']==14 and charges==1,'bulk seeds confirmed exactly once '+mode)
                check(len(receipts)==1,'retry retains the same request ID')
                page.locator('[data-shop-tab=tools]').click()
                page.locator('[data-buy-bait]').click()
                slider.fill('5')
                expect(page.locator('.market-total')).to_contain_text('35')
                page.locator('form.market-quantity button[type=submit]').click()
                expect(page.locator('.panel-feedback')).to_contain_text('เรียบร้อย',timeout=15000)
                check(saved['gold']==59865 and saved['harvestInventory']['fishing-bait']==5 and len(receipts)==2,'bait uses slider and exact server debit')
                page.locator('#shop-close').click()
                click_farm_menu(page,'account')
                page.locator('#auth-save').click();page.wait_for_timeout(900)
                check(saved['seedInventory']['turnip-lv1']==14 and saved['harvestInventory']['fishing-bait']==5,'post-purchase save preserves stock')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
