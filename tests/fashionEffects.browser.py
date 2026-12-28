"""Local mock-only cosmetic catalog and animation regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/santaWingReward.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,copy,json,os,time,datetime,io
from PIL import Image,ImageChops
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
    for width,height in [(1280,800),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,is_mobile=width<500)
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=copy.deepcopy(original); room_open=False; draws=0
        effects=['firefly-aura','sakura-wings','star-halo']
        owned=effects if width>=500 else effects[:2]
        saved['harvestInventory'].update({i:1 for i in ['wing01','wing02','santa-hat',*owned]})
        room_open=True
        os.makedirs('work/fashion-screens',exist_ok=True)
        page.clock.set_fixed_time(datetime.datetime(2026,12,27,5,20,tzinfo=datetime.timezone.utc))
        def handler(route):
            global saved,room_open,draws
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
                if incoming.get('adminRevision',0)!=saved.get('adminRevision',0):
                    return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Admin update pending','code':'P0001'}))
                for item in ['wing01','wing02','santa-hat',*effects]:
                    incoming['harvestInventory'][item]=saved['harvestInventory'].get(item,0)
                saved=incoming
            elif path=='/rest/v1/rpc/coop_growth_percent':body=20
            elif path=='/rest/v1/rpc/farm_is_staff':body=False
            elif path=='/rest/v1/rpc/farm_santa_rewards_draw':
                draws+=1;body={'status':'complete','awards':[]}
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
        expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
        check('999' in page.locator('#header-level').inner_text(),'saved farm gold restored correctly')
        page.wait_for_timeout(2200)
        def open_menu(action):
            target=page.locator('[data-action='+action+']')
            if not target.is_visible():page.locator('#farm-menu-toggle').click()
            target.click()
        # Assets are visible only when owned; switch/equip and save using the real UI.
        click_farm_menu(page,'inventory')
        check(page.locator('[data-wing-toggle]').count()==len(owned)+2,'owned-only fashion listing, legacy wings retained')
        page.screenshot(path=f'work/fashion-screens/inventory-{width}.png')
        page.locator('#shop-close').click()
        # camera y is clamped near north edge; sprite feet at y304.
        center_x=width//2
        crop={'x':center_x-75,'y':195,'width':150,'height':135}
        slot_by={'firefly-aura':'other','sakura-wings':'back','star-halo':'head'}
        equipped={'head':None,'back':None,'other':None}
        for effect in owned:
            click_farm_menu(page,'inventory')
            page.locator(f'[data-wing-toggle={effect}]').click()
            expect(page.locator(f'[data-wing-toggle={effect}]')).to_have_attribute('aria-pressed','true')
            equipped[slot_by[effect]]=effect
            check(page.locator('[data-wing-toggle][aria-pressed=true]').count()==sum(v is not None for v in equipped.values()),'independent fashion slots '+effect)
            page.locator('#shop-close').click()
            page.wait_for_timeout(1300)
            for _ in range(100):
                if saved.get('equippedFashion')==equipped:break
                page.wait_for_timeout(50)
            check(saved.get('equippedFashion')==equipped and saved['harvestInventory'][effect]==1,'save keeps equipment and authoritative count '+effect)
            before=page.screenshot(clip=crop,path=f'work/fashion-screens/{effect}-{width}-a.png')
            page.wait_for_timeout(230)
            after=page.screenshot(clip=crop,path=f'work/fashion-screens/{effect}-{width}-b.png')
            diff=ImageChops.difference(Image.open(io.BytesIO(before)).convert('RGB'),Image.open(io.BytesIO(after)).convert('RGB'))
            check(diff.getbbox() is not None,'animated frame changed '+effect)
        # Inject one actual Co-op broadcast using its existing wire format.
        topic='realtime:coop-'+uid
        check(topic in sockets,'co-op room connected')
        socket,join,_=sockets[topic]
        socket.send(json.dumps([join,None,topic,'broadcast',{'type':'broadcast','event':'position','payload':{'id':friend,'name':'peer','wing':'sakura-wings','hat':False,'fishing':False,'outfit':'gardener-man','x':900,'y':304}}]))
        page.wait_for_timeout(600)
        page.screenshot(path=f'work/fashion-screens/peer-{width}.png')
        # Unknown effect ignored rather than allocating unrecognized rendering.
        socket.send(json.dumps([join,None,topic,'broadcast',{'type':'broadcast','event':'position','payload':{'id':friend,'name':'peer','wing':'bogus-effect','hat':False,'fishing':False,'outfit':'gardener-man','x':900,'y':304}}]))
        page.wait_for_timeout(400)
        page.screenshot(path=f'work/fashion-screens/peer-removed-{width}.png')
        page.reload()
        page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        page.locator('#start-screen').wait_for(state='hidden')
        click_farm_menu(page,'inventory')
        expect(page.locator(f'[data-wing-toggle={owned[-1]}]')).to_have_attribute('aria-pressed','true')
        page.locator(f'[data-wing-toggle={owned[-1]}]').click()
        expect(page.locator(f'[data-wing-toggle={owned[-1]}]')).to_have_attribute('aria-pressed','false')
        page.locator('#shop-close').click();page.wait_for_timeout(1300)
        equipped[slot_by[owned[-1]]]=None
        for _ in range(100):
            if saved.get('equippedFashion')==equipped:break
            page.wait_for_timeout(50)
        check(saved.get('equippedFashion')==equipped,'unequip one slot preserves other slots')
        check(saved['gold']==999 and saved['seedInventory']=={'turnip-lv1':4} and saved['level']==3,'cosmetics leave economy, level and seed inventory unchanged')
        check(not any(path.endswith('/admin_farm_item') or path.endswith('/farm_buy_bulk') or path.endswith('/farm_adjust_item') for _,path,_ in reqs),'equip never grants or purchases')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
