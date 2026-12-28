"""Local mock-only read-only Mini Farm PiP regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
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
    for mode in ['native-home','native-guest','unsupported']:
        hosting=mode!='native-guest'
        page=browser.new_page(viewport={'width':1280,'height':800})
        if mode=='unsupported':page.add_init_script("Object.defineProperty(window,'documentPictureInPicture',{configurable:true,value:undefined});")
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=dict(original); room_open=hosting
        now=int(time.time()*1000)
        def plot(col,crop,owner,watered,row=10):
            return {'col':col,'row':row,'tilled':True,'plantedAt':now-400000,'wateredAt':watered,'plantedBy':owner,'tilledBy':owner,'cropId':crop,'cropLevel':1}
        saved['plots']=[plot(5,'turnip',uid,None),plot(6,'carrot',uid,now-20000,11),plot(7,'potato',None,now-400000),plot(8,'pumpkin',friend,now-400000)]
        remote={**original,'plots':[plot(5,'tomato',uid,now-30000),plot(6,'pumpkin',friend,now-400000),plot(7,'pumpkin',None,now-400000)],'plotRevision':10}
        saved['plotRevision']=1
        os.makedirs('work/mini-farm-screens',exist_ok=True)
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
            elif path=='/rest/v1/farms':body={'snapshot':remote if friend in url else saved}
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
        click_farm_menu(page,'settings')
        panel=page.locator('#mini-farm-settings')
        expect(panel).to_be_visible()
        auto=panel.locator('#mini-farm-auto')
        check(not auto.is_checked(),'auto preference defaults off')
        page.screenshot(path=f'work/mini-farm-screens/settings-{mode}.png')
        if mode=='unsupported':
            check(auto.is_disabled(),'unsupported browser cannot attempt auto window')
            panel.locator('#mini-farm-open').click()
            inline=page.locator('#mini-farm-inline')
            expect(inline).to_be_visible()
            expect(inline.locator('.mini-crop')).to_have_count(3)
            check('ฟักทอง' not in inline.inner_text(),'foreign crop omitted in unsupported inline fallback')
            check(inline.locator('button').count()==1,'only return control, no harvesting')
            page.screenshot(path='work/mini-farm-screens/inline.png')
            page.locator('#shop-close').click();expect(inline).to_have_count(0)
        else:
            check(not auto.is_disabled(),'native Document PiP API detected')
            # Default OFF, then local-only opt-in. No media activation workaround.
            auto.check()
            check(page.evaluate("localStorage.getItem('softfarm.miniFarm.auto.v1')")=='on','auto persists local preference')
            # CDP evaluate itself can create activation; wait within browser before blur.
            outcome=page.evaluate("""()=>new Promise(resolve=>setTimeout(()=>{
              const active=navigator.userActivation.isActive;
              const before=!!documentPictureInPicture.window;
              window.dispatchEvent(new Event('blur'));
              setTimeout(()=>resolve({active,before,after:!!documentPictureInPicture.window}),500);
            },6500))""")
            check(not outcome['active'] and not outcome['before'] and not outcome['after'],'no automatic opening without real activation')
            expect(panel.locator('#mini-farm-status')).to_contain_text('ไม่ได้ให้สิทธิ์')
            auto.uncheck()
            check(page.evaluate("localStorage.getItem('softfarm.miniFarm.auto.v1')")=='off','turning off auto preference persists')
            req_count=lambda: len([1 for _,path,_ in reqs if path=='/rest/v1/farms' or path.endswith('/save_game_farm') or path.endswith('/coop_act')])
            before=req_count()
            page.evaluate('()=>{const api=documentPictureInPicture, original=api.requestWindow.bind(api);api.requestWindow=opts=>{window.__pipOptions=opts;return original(opts)}}')
            panel.locator('#mini-farm-open').click()
            try:
                page.wait_for_function("documentPictureInPicture.window?.document.querySelector('.mini-crop')",timeout=7000)
            except:
                print('NATIVE PIP STATUS',panel.locator('#mini-farm-status').inner_text(),flush=True)
                raise
            check(page.evaluate("documentPictureInPicture.window.document.querySelectorAll('.mini-crop').length")== (4 if mode=='native-guest' else 3),'actual Document PiP only own planted crops, including current guest own crops')
            check('ฟักทอง' not in page.evaluate("documentPictureInPicture.window.document.body.innerText"),'foreign and unattributed remote crop hidden')
            check(page.evaluate("documentPictureInPicture.window.document.querySelectorAll('button').length")==1,'PiP has return control only')
            check(page.evaluate("""()=>{const w=documentPictureInPicture.window,d=w.document;
              const clear=e=>w.getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)';
              return clear(d.documentElement)&&clear(d.body)&&clear(d.querySelector('.mini-farm'))&&
                [...d.querySelectorAll('.mini-map,.mini-field')].every(e=>clear(e)&&w.getComputedStyle(e).borderTopWidth==='0px')
            }"""),'compact PiP no opaque CSS cards or SVG backgrounds')
            size=page.evaluate('({width:documentPictureInPicture.window.innerWidth,height:documentPictureInPicture.window.innerHeight})')
            print('Actual browser PiP size:',size,flush=True)
            check(page.evaluate('window.__pipOptions.width===240 && window.__pipOptions.height===180 && window.__pipOptions.preferInitialWindowPlacement'),'requests compact browser dimensions; native OS may clamp or test viewport override')
            check(page.evaluate("documentPictureInPicture.window.document.querySelectorAll('.mini-crop.ready').length")==1,'one ready crop status for accessibility')
            check(page.evaluate("documentPictureInPicture.window.document.querySelectorAll('.mini-crop.dry').length")==1,'one dry crop status for accessibility')
            check(page.evaluate("""()=>{const doc=documentPictureInPicture.window.document;
              const plants=[...doc.querySelectorAll('.mini-map[data-map=home] .mini-crop')];
              const p=(col,row)=>plants.find(x=>+x.dataset.logicalCol===col&&+x.dataset.logicalRow===row);
              const xy=x=>x.getAttribute('transform').match(/-?[0-9]+/g).map(Number);
              const [x,y]=xy(p(5,10)),[ax,ay]=xy(p(6,11)),[bx,by]=xy(p(7,10));
              return ax-x===32&&ay-y===32&&bx-x===96&&by===y&&plants.every(x=>x.querySelector('.mini-art rect'));
            }"""),'actual field grid preserves crop deltas, including different row')
            check(page.evaluate("""async()=>{const art=await import('/src/world/cropArtwork.ts'),doc=documentPictureInPicture.window.document;
              return [...doc.querySelectorAll('.mini-crop')].every(x=>{
                const source=art.cropArtwork(x.dataset.crop,+x.dataset.frame),rendered=[...x.querySelectorAll('.mini-art rect')];
                return source.length===rendered.length&&source.every((run,i)=>+rendered[i].getAttribute('x')===run.x&&+rendered[i].getAttribute('y')===run.y&&+rendered[i].getAttribute('width')===run.w&&rendered[i].getAttribute('fill')==='#'+run.color.toString(16).padStart(6,'0'));
              })}"""),'all picture pixels reuse exact crop artwork geometry')
            check(page.evaluate("!documentPictureInPicture.window.document.querySelector('.mini-summary,.mini-progress,small')"),'no status list or numerical countdown')
            previous=page.evaluate("documentPictureInPicture.window.document.querySelector('.mini-crop[data-crop=carrot]').dataset.frame")
            page.wait_for_timeout(2200)
            check(req_count()==before,'no additional farm data queries/saves/actions caused by PiP')
            check(page.evaluate("""()=>{const doc=documentPictureInPicture.window.document;return [...doc.querySelectorAll('.mini-field')].every(svg=>[...svg.children].every(n=>n.matches('.mini-crop')))&&!doc.querySelector('.mini-state-mark')
            }"""),'picture renders only crop sprites, no map, soil, tile or marker visuals')
            check(page.evaluate("!documentPictureInPicture.window.document.querySelector('[data-crop=pumpkin]')"),'foreign pumpkin sprite not rendered')
            if mode=='native-guest':
                check(page.evaluate("documentPictureInPicture.window.document.querySelectorAll('.mini-map[data-map=coop] .mini-crop[data-crop=tomato]').length")==1,'only own current remote tomato in separate Co-op picture')
            # Advance browser-local clock only; no game action or server update.
            page.evaluate("window.oldMiniClock=Date.now;Date.now=()=>window.oldMiniClock()+600000")
            page.wait_for_function("documentPictureInPicture.window.document.querySelector('.mini-crop[data-crop=carrot]').dataset.frame!=='"+previous+"'")
            page.evaluate("Date.now=window.oldMiniClock")
            check(True,'local growth changes the real sprite frame')
            # Capture exact actual PiP target if Chrome exposes it to Playwright.
            other=[p for p in page.context.pages if p!=page]
            if other:
                try:
                    other[-1].set_viewport_size({'width':240,'height':180})
                    other[-1].screenshot(path=f'work/mini-farm-screens/pip-{mode}.png')
                except Exception as e:print('PiP screenshot target unavailable',str(e),flush=True)
            # Closing settings must NOT close floating panel.
            page.locator('#shop-close').click()
            check(page.evaluate('!!documentPictureInPicture.window'),'PiP remains open when settings closes')
            page.evaluate("documentPictureInPicture.window.document.querySelector('#mini-farm-return').click()")
            page.wait_for_function("!documentPictureInPicture.window")
            check(not page.evaluate('!!documentPictureInPicture.window'),'return control closes floating panel')
            if mode=='native-home':
                click_farm_menu(page,'settings');page.locator('#mini-farm-open').click()
                page.wait_for_function("documentPictureInPicture.window?.document.querySelector('.mini-crop')")
                page.evaluate("documentPictureInPicture.window.close()")
                page.wait_for_function("!documentPictureInPicture.window")
                page.locator('#mini-farm-open').click()
                page.wait_for_function("documentPictureInPicture.window?.document.querySelector('.mini-crop')")
                check(True,'manual close cleans up and allows reopen')
                page.locator('#shop-close').click()
                click_farm_menu(page,'account')
                page.locator('#auth-logout').click()
                page.wait_for_function("!documentPictureInPicture.window",timeout=15000)
                check(True,'logout closes private floating window')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
