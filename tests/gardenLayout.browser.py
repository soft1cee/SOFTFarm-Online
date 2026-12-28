"""Local mock-only garden layout, soil and ownership glow visual regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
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
    for width,height,reduced in [(1280,800,False),(390,844,False),(390,844,True)]:
        hosting=False
        if os.environ.get('BEFORE_LAYOUT') and reduced:continue
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,reduced_motion='reduce' if reduced else 'no-preference')
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=json.loads(json.dumps(original)); room_open=hosting
        now=int(time.time()*1000)
        def plot(col,row,owner,kind=None,wet=False):
            p={'col':col,'row':row,'tilled':True,'plantedAt':now-400000 if kind else None,'wateredAt':now-350000 if wet else None,'cropId':kind,'cropLevel':1 if kind else None,'growthRate':1.25}
            if owner:p.update(tilledBy=owner,plantedBy=owner if kind else None)
            return p
        saved['player']={'x':656,'y':816}
        saved['plots']=[plot(-8,21,uid),plot(-7,21,uid,'potato',True),plot(-6,21,friend),plot(4,10,friend),plot(5,10,uid),plot(6,10,friend,'carrot',True),plot(7,10,None,'turnip'),plot(17,10,uid,'tomato',True)]
        before=json.loads(json.dumps(saved['plots']))
        os.makedirs('work/garden-layout-screens',exist_ok=True)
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
        # Use real game camera and real Phaser objects. Set only the test browser's
        # visual clock to a future noon/dusk/night; do not alter saved timestamps.
        page.evaluate("()=>{window.realClock=Date.now;const now=Date.now();Date.now=()=>now+((720000-now%1440000+1440000)%1440000)}")
        page.mouse.move(width/2,height/2);page.mouse.wheel(0,1000);page.wait_for_timeout(600)
        tag='before' if os.environ.get('BEFORE_LAYOUT') else 'after'
        page.screenshot(path=f'work/garden-layout-screens/{tag}-day-{width}-{reduced}.png')
        page.evaluate("()=>{const now=window.realClock();Date.now=()=>now+((1380000-now%1440000+1440000)%1440000)}")
        page.wait_for_timeout(600)
        page.screenshot(path=f'work/garden-layout-screens/{tag}-night-{width}-{reduced}.png')
        page.evaluate("Date.now=window.realClock")
        if os.environ.get('BEFORE_LAYOUT'):page.close();continue
        # Real Phaser state: same owned-only Graphics objects reused throughout glow.
        page.evaluate("""async()=>{const src=performance.getEntriesByType('resource').find(e=>e.name.includes('/phaser.js'));const Phaser=(await import(src.name)).default;const proto=Phaser.GameObjects.Sprite.prototype,original=proto.setFrame;proto.setFrame=function(frame,...args){if(this.scene?.ownSoilHighlights)window.gardenScene=this.scene;return original.call(this,frame,...args)}}""")
        page.wait_for_function('!!window.gardenScene',timeout=10000)
        expected={'-8,21':(336,880),'-7,21':(336,912),'-6,21':(336,944),'4,10':(272,496),'5,10':(304,496),'6,10':(336,496),'7,10':(400,496),'17,10':(784,1008)}
        positions=page.evaluate("Object.fromEntries([...window.gardenScene.plotViews].map(([id,v])=>[id,[v.x,v.y]]))")
        check(positions=={k:list(v) for k,v in expected.items()},'all existing logical crop IDs restored at exact remapped physical positions')
        own_keys=page.evaluate("[...window.gardenScene.ownSoilHighlights.keys()].sort()")
        check(own_keys==sorted(['-8,21','-7,21','5,10','7,10','17,10']),'only own and legacy owner tilled plots have outline')
        page.evaluate("window.originalOutlines=[...window.gardenScene.ownSoilHighlights.values()]")
        save_count=sum(path.endswith('/save_game_farm') for _,path,_ in reqs)
        alphas=[]
        for _ in range(8):
            alphas.append(page.evaluate("window.gardenScene.ownSoilHighlights.get('-8,21').alpha"));page.wait_for_timeout(330)
        check(all(.77<=a<=1.001 for a in alphas),'outline readable at every phase')
        if reduced:check(max(alphas)-min(alphas)<.001,'reduced motion has static outline')
        else:check(max(alphas)-min(alphas)>.14,'real slow glow changes opacity over cycle')
        check(page.evaluate("window.originalOutlines.every((g,i)=>g===[...window.gardenScene.ownSoilHighlights.values()][i])"),'same graphics instances reused during animation')
        check(sum(path.endswith('/save_game_farm') for _,path,_ in reqs)==save_count,'passive layout and glow never write farm')
        click_farm_menu(page,'account');page.locator('#auth-save').click()
        page.wait_for_timeout(1600)
        check(saved['plots']==before,'actual save preserves original logical IDs and every crop metadata field')
        check(saved['gold']==999 and saved['seedInventory']=={'turnip-lv1':4},'metadata-only layout leaves inventory and money unchanged')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
