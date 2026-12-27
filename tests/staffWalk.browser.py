"""Local mock-only staff warp regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/staffWalk.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,json,os,time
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
original={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
    for hosting,width,height in [(False,1280,800),(True,1280,800),(True,390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,is_mobile=width<500)
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=dict(original); room_open=hosting; staff=hosting; target_online=True
        def handler(route):
            global saved,room_open,target_online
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
            elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
            elif path=='/rest/v1/rpc/coop_growth_percent':body=20
            elif path=='/rest/v1/rpc/farm_is_staff':body=staff
            elif path=='/rest/v1/rpc/farm_staff_roster':
                body=[{'id':friend,'name':'farmer','online':target_online,'warpable':target_online},{'id':'33333333-3333-4333-8333-333333333333','name':'offline','online':False,'warpable':False}]
            elif path=='/rest/v1/rpc/farm_observe':
                t=json.loads(req.post_data or '{}').get('target')
                body=[{'id':t,'name':'farmer' if t==friend else 'offline','online':t==friend and target_online,'gold':777,'outfit':'owner-monk','items':{'wing01':2,'egg':5},'seeds':{'turnip-lv1':7},'hoes':{'stone':3}}]
            elif path=='/rest/v1/rpc/farm_staff_walk':
                args=json.loads(req.post_data or '{}')
                if not target_online:return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Player offline or not in game','code':'P0001'}))
                body={'id':friend,'map':friend,'name':'farmer','x':900,'y':320,'revision':'r1','state':None if args.get('p_revision')=='r1' else {'plots':[],'houseLevel':2},'peers':[{'id':friend,'name':'farmer','x':900,'y':320}]}
            elif path=='/rest/v1/rpc/farm_publish_presence_with_staff':body=[]

            elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
            elif path=='/rest/v1/friend_requests':body=[]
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

        if not staff:
            check(page.locator('[data-action=staff]').is_hidden(),'ordinary player cannot see staff menu')
            check(any(path.endswith('/farm_publish_presence_with_staff') for _,path,_ in reqs),'ordinary player uses existing heartbeat cadence')
            check(not any(path.endswith('/farm_staff_roster') or path.endswith('/farm_staff_walk') for _,path,_ in reqs),'ordinary UI never fetches roster or warp')
        else:
            page.locator('[data-action=staff]').wait_for(state='visible')
            page.locator('[data-action=staff]').click()
            roster=page.locator('.staff-player-list')
            roster.wait_for()
            check(roster.locator('button').count()==2,'staff sees both online and offline players')
            roster.get_by_role('button',name='O offline ออฟไลน์').click()
            check(page.get_by_role('button',name='วาร์ปไปหา',exact=True).is_disabled(),'offline warp disabled')
            page.get_by_label('ค้นหาชื่อผู้เล่น').fill('farmer')
            check(roster.locator('button').count()==1,'search filters by player name')
            check(not page.get_by_role('button',name='วาร์ปไปหา',exact=True).is_disabled(),'online non-friend warp enabled')
            page.wait_for_timeout(1000)
            os.makedirs('work/staff-screens',exist_ok=True)
            page.screenshot(path=f'work/staff-screens/roster-{width}.png')
            saved_before=dict(saved)
            page.get_by_role('button',name='วาร์ปไปหา',exact=True).click()
            page.locator('body.staff-visiting').wait_for(state='attached',timeout=15000)
            check(page.locator('#staff-follow').is_visible(),'warp shows return banner')
            page.wait_for_timeout(2300)
            walk_calls=lambda:[json.loads(data) for _,path,data in reqs if path.endswith('/farm_staff_walk')]
            initial=next(x for x in walk_calls() if x.get('p_map'))
            check(initial['p_map']==friend and initial['p_hidden']==False,'actual visible visit uses target current map')
            # Click the visible peer sprite, not a DOM/test hook. Camera follows
            # the staff avatar; peer is 24 world pixels to the left.
            before=len([1 for _,path,_ in reqs if path.endswith('/farm_observe')])
            zoom=max(width/2560,height/1440,1)
            click=page.touchscreen.tap if width<500 else page.mouse.click
            page.screenshot(path=f'work/staff-screens/before-click-{width}.png')
            click(width/2-24*zoom,280*zoom)
            expect(page.locator('.staff-profile')).to_be_visible(timeout=5000)
            expect(page.locator('.staff-profile')).to_contain_text('farmer')
            expect(page.locator('.staff-profile')).to_contain_text('777')
            expect(page.locator('.staff-profile')).to_contain_text('พระ')
            check(page.locator('.staff-inventory-grid article').count()==4,'read-only inventory shows exact items and seeds')
            check(page.locator('.staff-items').count()==0 and page.locator('.staff-inventory-grid button').count()==0,'inspection never offers item mutation')
            check(len([1 for _,path,_ in reqs if path.endswith('/farm_observe')])==before+1,'one inspection request only')
            page.screenshot(path=f'work/staff-screens/inspection-{width}.png')
            page.locator('#shop-close').click()
            # Wait for the game update to clear its modal keyboard state.
            page.wait_for_timeout(180)
            page.keyboard.down('d');page.wait_for_timeout(900);page.keyboard.up('d');page.wait_for_timeout(1800)
            moved=walk_calls()[-1]
            check(moved['px']!=initial['px'] or moved['py']!=initial['py'],'staff avatar walks in target map')
            check(saved==saved_before,'no farm save or currency/item change while visiting')
            check(not any(path.endswith('/coop_join') for _,path,_ in reqs),'no friendship/co-op membership bypass or bonus')
            page.screenshot(path=f'work/staff-screens/visit-{width}.png')
            page.get_by_role('button',name='กลับฟาร์มตัวเอง').click()
            page.locator('body.staff-visiting').wait_for(state='detached',timeout=15000)
            check('999' in page.locator('#header-level').inner_text(),'returned to own farm with same gold')
            page.locator('[data-action=account]').click();page.locator('#auth-save').click();page.wait_for_timeout(1000)
            check(saved['player']==saved_before['player'] and saved['gold']==999 and saved['seedInventory']['turnip-lv1']==4,'saved return position and resources equal original')
            page.locator('#account-close').click()
            page.locator('[data-action=staff]').click()
            page.locator('[data-staff-player="'+friend+'"]').click()
            page.get_by_role('button',name='วาร์ปไปหา',exact=True).click()
            page.locator('body.staff-visiting').wait_for(state='attached',timeout=15000)
            target_online=False
            page.locator('body.staff-visiting').wait_for(state='detached',timeout=15000)
            check(not page.locator('#staff-follow').is_visible(),'automatic safe return after target goes offline')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
