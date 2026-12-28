"""Local mock-only multi-fashion slot UI, saving and peer regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/santaWingReward.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,copy,json,os,time,datetime,io
from PIL import Image,ImageChops
from urllib.parse import urlparse
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.sync_api import sync_playwright,expect
base_url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4343/')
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
        head='farm-fashion-straw-hat';next_head='farm-fashion-fox-ears';back='farm-fashion-woven-basket';other='farm-fashion-rain-cloud'
        effects=[head,next_head,back,other,'star-halo','firefly-aura']
        owned=effects
        saved['harvestInventory'].update({i:1 for i in ['wing01','wing02','santa-hat',*owned]})
        saved['equippedWing']='star-halo';saved['santaHatEquipped']=True # legacy conflict; Santa wins
        room_open=True
        out=os.environ.get('MULTI_FASHION_SCREENSHOTS','work/multi-fashion-screens');os.makedirs(out,exist_ok=True)
        page.clock.set_fixed_time(datetime.datetime(2026,12,27,5,20,tzinfo=datetime.timezone.utc))
        def expose(route):
            response=route.fetch();route.fulfill(response=response,body=response.text()+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
        page.route('**/src/startGame.ts*',expose)
        positions=[]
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
            elif path=='/rest/v1/rpc/farm_publish_presence_with_staff':body=[{'id':'33333333-3333-4333-8333-333333333333','name':'staff','x':930,'y':304,'outfit':'gardener-man','fashion':{'head':head,'back':back,'other':other},'wing':back,'hat':False}]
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
                    if event=='broadcast' and payload.get('event')=='position':positions.append(payload.get('payload'))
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
        # Legacy Santa+head conflict migrates to a single head, with no inventory loss.
        def state():return page.evaluate("window.testFarm().equippedFashion")
        check(state()=={'head':'santa-hat','back':None,'other':None},'legacy Santa wins conflicting old head effect')
        open_menu('inventory')
        check(page.locator('[data-wing-toggle]').count()==len(owned)+2,'owned-only inventory')
        def press(id):
            page.locator(f'[data-wing-toggle={id}]').click()
            expect(page.locator(f'[data-wing-toggle={id}]')).to_have_attribute('aria-pressed','true')
        press(head);press(back);press(other)
        check(state()=={'head':head,'back':back,'other':other},'actual inventory equips all three slots together')
        check(page.locator('[data-wing-toggle][aria-pressed=true]').count()==3,'three active inventory cards without separate visible categories')
        press(next_head)
        expected={'head':next_head,'back':back,'other':other}
        check(state()==expected and page.locator('[data-wing-toggle][aria-pressed=true]').count()==3,'same head slot replaces only previous head')
        page.locator('#shop-close').click()
        for _ in range(100):
            if saved.get('equippedFashion')==expected:break
            page.wait_for_timeout(50)
        check(saved.get('equippedFashion')==expected and saved['fashionCatalogVersion']==2 and saved['equippedWing']==back and not saved['santaHatEquipped'],'modern snapshot and legacy projection stored')
        check(page.evaluate('Object.keys(window.testFarm().selfFashionLayers).length')==3,'three actual world layers')
        page.screenshot(path=os.path.join(out,f'multiple-{width}.png'))
        # Existing Co-op packet carries compact slot IDs; mock peer count only.
        page.evaluate('window.testFarm().coopPositionPublisher.setPeerCount(1)')
        page.wait_for_timeout(800)
        published=page.evaluate('JSON.parse(window.testFarm().coopPositionPublisher.lastPayload)')
        check(published.get('fashion')==expected and published.get('wing')==back,'existing position publisher carries all three IDs')
        topic='realtime:coop-'+uid;check(topic in sockets,'co-op room connected')
        socket,join,_=sockets[topic]
        def peer(fashion=None,wing='wing01',hat=False):
            payload={'id':friend,'name':'peer','wing':wing,'hat':hat,'fishing':False,'outfit':'gardener-man','x':900,'y':304}
            if fashion is not None:payload['fashion']=fashion
            socket.send(json.dumps([join,None,topic,'broadcast',{'type':'broadcast','event':'position','payload':payload}]))
            page.wait_for_timeout(450)
        peer(expected)
        check(page.evaluate("id=>Object.keys(window.testFarm().peerFashionLayers.get(id)||{}).length",friend)==3,'modern Co-op peer shows three slots')
        peer({'head':'bogus','back':head,'other':other})
        check(page.evaluate("id=>Object.keys(window.testFarm().peerFashionLayers.get(id)||{})",friend)==['other'],'invalid or wrong-slot peer IDs ignored, other preserved')
        peer(None,'wing01',True)
        check(page.evaluate("id=>window.testFarm().peerTargets.get(id).fashion",friend)=={'head':'santa-hat','back':'wing01','other':None},'legacy peer appearance decoded, Santa head plus back wing')
        staff='33333333-3333-4333-8333-333333333333'
        for _ in range(80):
            if page.evaluate("id=>Object.keys(window.testFarm().walkPeers.get(id)?.layers||{}).length",staff)==3:break
            page.wait_for_timeout(50)
        check(page.evaluate("id=>Object.keys(window.testFarm().walkPeers.get(id)?.layers||{}).length",staff)==3,'existing staff presence RPC renders three slots without new polling')
        # Realtime admin removal supplies canonical inventory, omitting removed
        # count; the back slot clears, unaffected head and other remain equipped.
        farmtopic='realtime:softfarm-'+uid
        sock,fjoin,changes=sockets[farmtopic]
        sub=next(i+1 for i,c in enumerate(changes) if c.get('table')=='farms')
        saved['harvestInventory'].pop(back,None);saved['equippedFashion']['back']=None;saved['adminRevision']=saved.get('adminRevision',0)+1;saved['saveSource']='admin';saved['adminItem']='item:'+back
        body={'schema':'public','table':'farms','commit_timestamp':'2026-12-27T12:00:00Z','type':'UPDATE','errors':None,'columns':[{'name':'snapshot','type':'jsonb'},{'name':'owner_id','type':'uuid'}],'record':{'snapshot':saved,'owner_id':uid},'old_record':{'owner_id':uid}}
        sock.send(json.dumps([fjoin,None,farmtopic,'postgres_changes',{'ids':[sub],'data':body}]))
        page.wait_for_timeout(500)
        expected['back']=None
        check(state()==expected,'admin removal clears only affected slot')
        page.reload();page.locator('body.game-ready').wait_for(state='attached',timeout=30000);page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000);page.locator('#start-screen').wait_for(state='hidden')
        check(state()==expected,'reload preserves canonical selected slots')
        open_menu('inventory')
        # Explicit Santa toggle replaces the current head; other remains.
        santa=page.locator('button.inventory-card').filter(has_text='Santa Hat')
        if not santa.count():santa=page.locator('button.inventory-card').filter(has_text='Santa hat')
        santa.click()
        check(state()=={'head':'santa-hat','back':None,'other':other},'Santa hat replaces head, other slot intact')
        santa.click();check(state()=={'head':None,'back':None,'other':other},'Santa toggles off independently')
        page.locator('#shop-close').click()
        for _ in range(100):
            if saved.get('equippedFashion')=={'head':None,'back':None,'other':other}:break
            page.wait_for_timeout(50)
        check(saved.get('equippedFashion')=={'head':None,'back':None,'other':other},'Santa slot removal persisted before logout')
        # Logout and immediate sign-in uses saved modern slots, no ghost layers.
        open_menu('account');page.locator('#auth-logout').click()
        page.locator('#start-screen').wait_for(state='visible',timeout=15000)
        page.locator('#gate-username').fill('testplayer');page.locator('#gate-password').fill('fakepass123');page.locator('#login-submit').click()
        page.locator('body.game-ready').wait_for(state='attached',timeout=30000);page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000);page.locator('#start-screen').wait_for(state='hidden')
        for _ in range(100):
            if state()=={'head':None,'back':None,'other':other}:break
            page.wait_for_timeout(50)
        check(state()=={'head':None,'back':None,'other':other},'logout/login restores current slots')
        channels=page.evaluate("async()=>{const {supabase}=await import('/src/services/supabase.ts');return supabase.getChannels().map(c=>c.topic)}")
        check(len(channels)==len(set(channels)) and channels.count('realtime:softfarm-sales')==1 and page.locator('canvas').count()==1,'relogin leaves one canvas, no duplicate realtime topics')
        check(saved['gold']==999 and saved['seedInventory']=={'turnip-lv1':4},'equipping does not affect economy')
        check(not any(path.endswith('/admin_farm_item') or path.endswith('/farm_buy_bulk') or path.endswith('/farm_adjust_item') for _,path,_ in reqs),'equip never grants or purchases')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
