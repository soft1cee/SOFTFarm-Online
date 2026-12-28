"""Local mock-only self grant regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/staffWalk.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,json,os,time,re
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
    for hosting,width,height in [(False,1280,800),(True,1280,800),(True,390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,is_mobile=width<500)
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=json.loads(json.dumps(original)); room_open=hosting; staff=hosting; target_online=True; receipts={}; grant_calls=[]; fail=False
        def handler(route):
            global saved,room_open,target_online,fail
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
            elif path=='/rest/v1/rpc/farm_staff_grant_self':
                args=json.loads(req.post_data);grant_calls.append(args)
                assert 'target' not in args and 'p_target' not in args
                if fail or not staff:return route.fulfill(status=403,headers=headers,body=json.dumps({'message':'Staff only','code':'42501'}))
                rid=args['p_request_id']
                if rid not in receipts:
                    assert args['p_revision']==saved.get('adminRevision',0)
                    kind,key=args['p_item'].split(':')
                    inv=saved['harvestInventory' if kind=='item' else 'seedInventory']
                    inv[key]=inv.get(key,0)+args['p_quantity']
                    saved['adminRevision']=saved.get('adminRevision',0)+1
                    saved['saveSource']='admin';saved['adminItem']=args['p_item']
                    receipts[rid]=args
                    if width==1280:return route.fulfill(status=503,headers=headers,body=json.dumps({'message':'lost response after commit','code':'08006'}))
                else:assert receipts[rid]==args,'idempotent retry must have exact same payload'
                body={'state':saved,'requestId':rid,'item':args['p_item'],'quantity':args['p_quantity']}
            elif path=='/rest/v1/rpc/coop_growth_percent':body=20
            elif path=='/rest/v1/rpc/farm_is_staff':body=staff
            elif path=='/rest/v1/rpc/farm_staff_roster':
                body=[{'id':friend,'name':'farmer','online':target_online,'warpable':target_online,'coopWarpable':target_online},{'id':'33333333-3333-4333-8333-333333333333','name':'offline','online':False,'warpable':False}]
            elif path=='/rest/v1/rpc/farm_observe':
                t=json.loads(req.post_data or '{}').get('target')
                body=[{'id':t,'name':'farmer' if t==friend else 'offline','online':t==friend and target_online,'gold':777,'outfit':'owner-monk','items':{'wing01':2,'egg':5},'seeds':{'turnip-lv1':7},'hoes':{'stone':3}}]
            elif path=='/rest/v1/rpc/farm_staff_coop_target':body={'map':friend,'name':'farmer','x':900,'y':320}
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

        click_farm_menu(page,'inventory')
        grant=page.locator('#staff-self-grant')
        if not staff:
            check(grant.count()==0,'ordinary player cannot see self grant')
            check(not grant_calls,'ordinary client sends no grant RPC')
        else:
            expect(grant).to_be_visible()
            os.makedirs('work/self-grant-screens',exist_ok=True)
            grant.locator('#staff-grant-open').click()
            picker=grant.locator('#staff-grant-picker-list')
            expect(picker).to_be_visible()
            check(picker.locator('.grant-picker-groups button').count()==8,'seven item groups plus all')
            picker.locator('[data-group="เมล็ดพันธุ์"]').click()
            check(picker.locator('[data-grant-option^="seed:"]').count()==25,'all 25 seeds have selectable visual cards')
            check(picker.locator('[data-grant-option^="seed:"] svg.item-art').count()==25,'seed visuals reuse actual crop artwork')
            page.screenshot(path=f'work/self-grant-screens/picker-seeds-{width}.png')
            picker.locator('[data-group="ตกปลา"]').click()
            check(picker.locator('[data-grant-option="item:wooden-rod"] img').count()==1,'rod uses actual fishing asset')
            picker.locator('#staff-grant-search').fill('wing01')
            expect(picker.locator('.grant-picker-card')).to_have_count(1)
            expect(picker.locator('.grant-picker-card')).to_contain_text('Wing01')
            check(picker.locator('.grant-picker-card .grant-item-art').is_visible(),'fashion preview visible')
            check(grant.locator('#staff-grant-submit').is_disabled(),'cannot grant old selection while picker open')
            picker.locator('#staff-grant-search').fill('ไม่มีไอเทมนี้')
            expect(picker.locator('.grant-picker-empty')).to_be_visible()
            picker.locator('#staff-grant-search').fill('')
            picker.locator('[data-group="แฟชั่น"]').click()
            catalog=open(os.path.join(os.path.dirname(__file__),'..','src','simulation','fashionEffects.ts'),encoding='utf-8').read()
            fashion_count=len(re.findall(r"'farm-fashion-[^']+'\s*:\s*\{name:",catalog))+5
            check(picker.locator('.grant-fashion-art').count()==fashion_count,'all current visual previews match rendered fashion effects')
            check(picker.locator('[data-grant-option="item:wing01"] svg').inner_html()!=picker.locator('[data-grant-option="item:wing02"] svg').inner_html(),'Wing01 and Wing02 distinct previews')
            check(not grant_calls,'browsing and search send no grant request')
            page.screenshot(path=f'work/self-grant-screens/picker-fashion-{width}.png')
            picker.locator('[data-grant-option="item:wing01"]').click()
            expect(picker).to_be_hidden()
            expect(grant.locator('#staff-grant-open')).to_contain_text('Wing01')
            grant.locator('#staff-grant-quantity').fill('0')
            check(grant.locator('#staff-grant-submit').is_disabled(),'zero amount blocked')
            grant.locator('#staff-grant-quantity').fill('1000001')
            check(grant.locator('#staff-grant-submit').is_disabled(),'oversize amount blocked')
            grant.locator('#staff-grant-quantity').fill('2')
            expect(grant.locator('#staff-grant-summary')).to_contain_text('หลังเพิ่ม 2')
            page.screenshot(path=f'work/self-grant-screens/grant-{width}.png')
            grant.locator('#staff-grant-submit').evaluate("button=>{button.click();button.click();}")
            expect(page.locator('#staff-grant-submit')).to_be_enabled(timeout=15000)
            expect(page.locator('[data-wing-toggle=wing01] strong')).to_have_text(re.compile(r'^[×x]2$'))
            expect(grant.locator('#staff-grant-item')).to_have_value('item:wing01')
            expect(grant.locator('#staff-grant-quantity')).to_have_value('1')
            check(saved['harvestInventory']['wing01']==2 and saved['gold']==999,'server confirmed self grant exact quantity without gold change')
            check(len(receipts)==1 and len(grant_calls)==(2 if width==1280 else 1),'duplicate submit and lost response processed only once')
            check(len({r['p_request_id'] for r in grant_calls})==1,'retry same UUID')
            page.screenshot(path=f'work/self-grant-screens/success-{width}.png')
            # Self grant remains unavailable while performing a normal staff Co-op visit.
            page.locator('#shop-close').click();click_farm_menu(page,'staff')
            page.get_by_role('button',name='เข้าร่วม Co-op',exact=True).click()
            expect(page.locator('#coop-location')).to_be_visible(timeout=15000)
            click_farm_menu(page,'inventory');expect(grant).to_have_count(0)
            check(len(receipts)==1,'no self grant on another player farm')
            page.locator('#shop-close').click();page.locator('#coop-return').click()
            expect(page.locator('#coop-location')).to_be_hidden(timeout=15000)
            click_farm_menu(page,'inventory');expect(grant).to_be_visible()
            # Force an authenticated server role rejection even though client still has role.
            expect(grant.locator('#staff-grant-item')).to_have_value('item:wing01')
            grant.locator('#staff-grant-quantity').fill('3')
            fail=True
            grant.locator('#staff-grant-submit').click()
            expect(grant).to_have_count(0,timeout=10000)
            check(saved['harvestInventory']['wing01']==2 and saved['adminRevision']==1,'server rejection did not mutate player inventory')
            check(len(receipts)==1,'failed request has no receipt/grant')
            page.screenshot(path=f'work/self-grant-screens/revoked-{width}.png')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
