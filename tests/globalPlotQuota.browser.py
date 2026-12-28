"""Local mock-only global plot quota regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/globalPlotQuota.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,copy,json,os,time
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
    for mode in ["till","plant"]:
        page=browser.new_page(viewport={'width':1280,'height':800})
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=copy.deepcopy(original); room_open=False
        remote_tilled=23 if mode=='till' else 22
        remote_planted=23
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
            elif path=='/rest/v1/farms':body={'snapshot':original if friend in url else saved}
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
        page.goto(base_url)
        page.locator('#gate-username').fill('testplayer');page.locator('#gate-password').fill('fakepass123')
        page.locator('#login-submit').click()
        page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        page.locator('#start-screen').wait_for(state='hidden')
        expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
        check('999' in page.locator('#header-level').inner_text(),'saved farm gold restored correctly')
        expect(page.locator('#plot-quota')).to_contain_text('พรวน',timeout=10000)
        page.wait_for_timeout(1800)

        if mode=='till':
            expect(page.locator('#plot-quota')).to_contain_text('พรวน 23/24')
            page.mouse.click(336,496);page.wait_for_timeout(1300)
            expect(page.locator('#plot-quota')).to_contain_text('พรวน 24/24')
            check(len(saved['plots'])==1 and saved['hoeCharges']['stone']==24,'house level 2 can till one more across all farms')
            page.mouse.click(400,496);page.wait_for_timeout(1300)
            check(len(saved['plots'])==1 and saved['hoeCharges']['stone']==24,'global limit blocks the next tile without consuming hoe charges')
            expect(page.locator('.farm-info')).to_contain_text('รวมทุกฟาร์ม')
        else:
            expect(page.locator('#plot-quota')).to_contain_text('ปลูก 23/24')
            page.mouse.click(336,496);page.wait_for_timeout(1300)
            expect(page.locator('#plot-quota')).to_contain_text('ปลูก 24/24')
            check(saved['plots'][0]['plantedAt'] is not None and saved['seedInventory']['turnip-lv1']==3,'planting 24th seed across maps succeeds')
            page.mouse.click(400,496);page.wait_for_timeout(1300)
            check(saved['plots'][1]['plantedAt'] is None and saved['seedInventory']['turnip-lv1']==3,'25th crop blocked without consuming seed')
            expect(page.locator('.farm-info')).to_contain_text('รวมทุกฟาร์ม')
        check(page.locator('.app-version').inner_text()=='SOFTFARM v'+json.load(open('package.json',encoding='utf-8'))['version'],'version displays package version')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
