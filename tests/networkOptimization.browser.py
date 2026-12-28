"""Local mock-only player regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/networkOptimization.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,json,os,time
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
original={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
    for hosting in [True,False]:
        page=browser.new_page(viewport={'width':1280,'height':800})
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=dict(original); room_open=hosting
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
            elif path=='/rest/v1/rpc/farm_buy_bulk':
                args=json.loads(req.post_data);key=args['p_item'];quantity=args['p_quantity']
                assert args['p_revision']==saved.get('adminRevision',0)
                saved['gold']-=quantity*args['p_unit_price'];saved['seedInventory'][key]=saved['seedInventory'].get(key,0)+quantity
                saved['adminRevision']=saved.get('adminRevision',0)+1
                saved['bulkPurchaseRevision']=saved.get('bulkPurchaseRevision',0)+1
                saved['saveSource']='bulk-purchase';body=saved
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
        expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
        check('999' in page.locator('#header-level').inner_text(),'saved farm gold restored correctly')
        page.wait_for_timeout(1800)
        if not hosting:
            click_farm_menu(page,'account')
            page.locator('.account-tabs button[data-tab=friends]').click()
            page.locator('#friend-list [data-action=visit-friend]').click()
            page.locator('#coop-location').wait_for(state='visible')
        room=uid if hosting else friend
        topic='realtime:coop-'+room
        page.wait_for_timeout(1000)
        matches=[x for t,x in subscriptions if t==topic]
        check(bool(matches),'actual player game entered expected Co-op room')
        check(len(matches[-1])==(0 if hosting else 1),'host avoids duplicate subscription; guest retains live farm updates')
        page.locator('#coop-growth-bonus:not([hidden])').wait_for(timeout=10000)
        check('20%' in page.locator('#coop-growth-bonus').inner_text(),'Co-op bonus remains server authoritative')
        if hosting:
            click_farm_menu(page,'account')
            page.wait_for_timeout(600)
            before=len([1 for m,path,_ in reqs if path=='/auth/v1/user'])
            page.locator('#auth-save').click()
            page.wait_for_timeout(900)
            after=len([1 for m,path,_ in reqs if path=='/auth/v1/user'])
            check(after==before,'saving makes no redundant auth user request')
            check(saved['gold']==999 and saved['seedInventory']['turnip-lv1']==4 and saved['harvestInventory']['turnip']==3,'exact resource values preserved in save')
            page.locator('#account-close').click()
            page.keyboard.down('d');page.wait_for_timeout(1400);page.keyboard.up('d')
            page.wait_for_timeout(1000)
            check(saved['gold']==999 and saved['seedInventory']['turnip-lv1']==4,'movement saves still preserve resources')
            click_farm_menu(page,'shop')
            page.locator('[data-shop-crop=turnip]').click()
            seed=page.locator('[data-buy-seed="turnip-lv1"]')
            seed.click();page.locator("form.market-quantity button[type=submit]").click();page.wait_for_timeout(1200)
            check(saved['gold']<999 and saved['seedInventory']['turnip-lv1']==5,'buying seed still persists both currency and inventory')
            page.locator('#shop-close').click()
        else:
            page.locator('#coop-return').click()
            page.locator('#coop-location').wait_for(state='hidden')
            check('999' in page.locator('#header-level').inner_text(),'return from guest room restores own state')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
