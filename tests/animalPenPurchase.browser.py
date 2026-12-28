"""Local mock-only animal pen purchase regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/animalPenPurchase.browser.py (Python Playwright, Chromium).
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
    for mode in ["normal","lost-response","insufficient","stale-save"]:
        page=browser.new_page(viewport={'width':1280,'height':800})
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=copy.deepcopy(original); room_open=False; charges=0
        if mode=='insufficient':saved['gold']=4999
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
                saved=incoming
                if timestamp:saved['animalPenPurchasedAt']=timestamp
            elif path=='/rest/v1/rpc/farm_purchase_animal_pen':
                args=json.loads(req.post_data)
                assert args['p_kind']=='chicken' and args['p_reset_token']=='r1'
                if saved['animalZonesUnlocked']['chicken']:body=saved
                elif saved['gold']<5000:
                    return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'เหรียญไม่พอ','code':'P0001'}))
                else:
                    assert args['p_revision']==saved['adminRevision']
                    assert saved['houseLevel']>=2
                    saved['gold']-=5000;charges+=1
                    saved['animalZonesUnlocked']['chicken']=True;saved['animalZoneUnlocked']=True
                    saved['adminRevision']+=1;saved['saveSource']='admin-pen'
                    saved['animalPenPurchasedAt']={'chicken':'2026-12-26T16:00:00Z'}
                    if mode=='lost-response':
                        return route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Connection lost after commit','code':'08006'}))
                    body=saved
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
        expect(page.locator('#header-level')).to_contain_text(str(4999 if mode=='insufficient' else 60000),timeout=15000)
        page.wait_for_timeout(1800)

        if mode=='stale-save':
            # Another tab purchases the pen immediately before this stale tab saves.
            saved['gold']-=5000;saved['adminRevision']+=1;saved['animalZonesUnlocked']['chicken']=True
            saved['animalZoneUnlocked']=True;saved['saveSource']='admin-pen'
            snapshot=copy.deepcopy(saved)
            page.keyboard.down('d');page.wait_for_timeout(1300);page.keyboard.up('d')
            page.locator('#farm-load-status').wait_for(state='visible',timeout=15000)
            check('สถานะคอกเปลี่ยน' in page.locator('#farm-load-message').inner_text(),'stale tab is explicitly blocked instead of overwriting server data')
            before=len([x for x in reqs if x[1].endswith('/save_game_farm')])
            page.wait_for_timeout(2200)
            check(before==len([x for x in reqs if x[1].endswith('/save_game_farm')]),'conflict stops automatic retries')
            check(saved==snapshot,'stale browser never overwrites new purchase or other saved fields')
        else:
            click_farm_menu(page,'shop');page.locator('[data-shop-tab=animals]').click()
            unlock=page.locator('[data-unlock-zone=chicken]')
            unlock.wait_for(state='visible')
            check(page.locator('[data-unlock-zone=cow]').is_disabled(),'cow remains locked behind house level 3')
            unlock.click()
            if mode=='insufficient':
                page.locator('.panel-feedback').filter(has_text='เหรียญไม่พอ').wait_for(timeout=15000)
                check(unlock.is_visible() and saved['gold']==4999 and not saved['animalZonesUnlocked']['chicken'] and charges==0,'failed server purchase leaves UI/coins/pen unchanged')
                expect(page.locator('#header-level')).to_contain_text('4999')
            else:
                page.locator('[data-buy-animal=chicken]').wait_for(state='visible',timeout=15000)
                expect(page.locator('#header-level')).to_contain_text('55000',timeout=15000)
                check(saved['animalZonesUnlocked']['chicken'] and saved['gold']==55000 and charges==1,'server confirmation unlocks pen and deducts exact price once '+mode)
                check(saved['seedInventory']==original['seedInventory'] and saved['harvestInventory']==original['harvestInventory'] and saved['player']==original['player'],'unrelated saved inventory and position unchanged')
                check(not page.locator('[data-unlock-zone=chicken]').count(),'already unlocked pen cannot be bought again')
                check(len([x for x in reqs if x[1].endswith('/farm_purchase_animal_pen')])==1,'one purchase RPC even when reconciling an ambiguous response')
                page.locator('#shop-close').click()
                click_farm_menu(page,'account');page.locator('#auth-save').click();page.wait_for_timeout(1200)
                check(saved['gold']==55000 and saved['animalZonesUnlocked']['chicken'] and saved['adminRevision']==4,'ordinary save after purchase retains exact gold, entitlement and server revision')
                check(saved['animalPenPurchasedAt']['chicken']=='2026-12-26T16:00:00Z','server purchase timestamp remains persisted')
                page.locator('#auth-load').click();page.wait_for_timeout(800)
                page.locator('#account-close').click()
                click_farm_menu(page,'shop');page.locator('[data-shop-tab=animals]').click()
                check(page.locator('[data-buy-animal=chicken]').is_visible(),'reloaded server save still shows purchased pen')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
