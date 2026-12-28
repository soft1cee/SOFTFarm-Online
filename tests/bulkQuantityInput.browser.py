"""Local mock-only exact typed bulk quantity editor regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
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
    for mode in ["typed-desktop","typed-mobile","affordable","discount","insufficient"]:
        mobile=mode in ("typed-mobile","affordable","insufficient")
        page=browser.new_page(viewport={'width':390,'height':844} if mobile else {'width':1280,'height':800},has_touch=mobile)
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=copy.deepcopy(original); room_open=False; charges=0
        if mode=='insufficient':saved['gold']=0
        if mode=='affordable':saved['gold']=1000
        if mode=='discount':saved.update(gold=900,discountUntil=int(time.time()*1000)+600000)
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
                    assert price==({'turnip-lv1':9 if mode=='discount' else 10,'fishing-bait':7}[key])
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
        expect(page.locator('#header-level')).to_contain_text(str(saved['gold']),timeout=15000)
        page.wait_for_timeout(1800)

        click_farm_menu(page,'shop')
        page.locator('[data-shop-crop=turnip]').click()
        page.locator('[data-buy-seed=turnip-lv1]').click()
        slider=page.locator('#shop-buy-quantity');entry=page.locator('#shop-buy-number')
        buy=page.locator('form.market-buy-quantity button[type=submit]');note=page.locator('#shop-buy-note');total=page.locator('.market-total')
        expect(entry).to_be_visible();expect(slider).to_be_visible()
        expect(entry).to_have_attribute('inputmode','numeric')
        check(page.evaluate("()=>{const input=document.querySelector('#shop-buy-number'),r=input.getBoundingClientRect();return parseFloat(getComputedStyle(input).fontSize)>=16&&r.left>=0&&r.right<=innerWidth}"),mode+' numeric keyboard and fitting field')
        if mode=='insufficient':
            expect(entry).to_be_disabled();expect(slider).to_be_disabled();expect(buy).to_be_disabled()
            expect(total).to_have_text('เหรียญไม่พอ')
            check(charges==0 and saved['gold']==0,'zero balance disables entry/slider/confirmation')
        elif mode in ('typed-desktop','typed-mobile'):
            # Real input, range and maximum synchronize; all invalid text blocks purchase.
            expect(entry).to_have_value('1')
            for invalid in ('','-1','0','1.5','1e2','abc'):
                entry.fill(invalid);expect(entry).to_have_attribute('aria-invalid','true');expect(buy).to_be_disabled()
                entry.press('Enter');expect(buy).to_be_disabled()
                check(charges==0,mode+' invalid '+repr(invalid)+' cannot purchase')
            entry.fill('37');expect(slider).to_have_value('37');expect(total).to_contain_text('370')
            entry.press('Enter');expect(entry).to_have_value('37');check(charges==0,'Enter finalizes valid entry without purchase')
            slider.fill('42');expect(entry).to_have_value('42');expect(total).to_contain_text('420')
            page.locator('[data-max]').click();expect(entry).to_have_value('999');expect(slider).to_have_value('999')
            entry.fill('1200');expect(buy).to_be_disabled();entry.press('Enter')
            expect(entry).to_have_value('999');expect(slider).to_have_value('999');expect(note).to_contain_text('999')
            check(charges==0,'999 hard maximum visibly clamps before purchase')
            entry.fill('37');expect(total).to_contain_text('370')
            # Use actual tap on phone, deliberate pointer click on desktop.
            (buy.tap if mobile else buy.click)()
            expect(page.locator('.panel-feedback')).to_be_visible(timeout=15000)
            check(charges==1 and saved['gold']==59630 and saved['seedInventory']['turnip-lv1']==41,'typed seed quantity exactly confirmed once')
            check(len(receipts)==1,'one seed purchase receipt')
            page.locator('[data-shop-tab=tools]').click();page.locator('[data-buy-bait]').click()
            entry.fill('13');expect(slider).to_have_value('13');expect(total).to_contain_text('91')
            slider.fill('5');expect(entry).to_have_value('5');expect(total).to_contain_text('35')
            entry.fill('13');entry.press('Enter');check(charges==1,'bait Enter only finalizes quantity')
            (buy.tap if mobile else buy.click)()
            expect(page.locator('.panel-feedback')).to_be_visible(timeout=15000)
            check(charges==2 and saved['harvestInventory']['fishing-bait']==13 and saved['gold']==59539,'bait exact integer amount confirmed once')
        else:
            expected=100
            expect(slider).to_have_attribute('max',str(expected));entry.fill('120');expect(buy).to_be_disabled()
            # Blur by clicking a neutral visible label. Clamps and explains the
            # available-balance maximum but never opens a purchase transaction.
            page.locator('.market-unit-price').click()
            expect(entry).to_have_value('100');expect(slider).to_have_value('100');expect(note).to_contain_text('เงินไม่พอ')
            check(charges==0,'blur visibly clamps to affordable maximum without charge')
            entry.fill('120');expect(buy).to_be_disabled()
            # Deliberate raw click on the currently disabled button may blur and
            # enable it before mouseup; verify this original gesture cannot buy.
            box=buy.bounding_box()
            (page.touchscreen.tap if mobile else page.mouse.click)(box['x']+box['width']/2,box['y']+box['height']/2)
            page.wait_for_timeout(250)
            check(charges==0,'blur-to-same-click cannot unexpectedly charge clamped quantity')
            if entry.input_value()=='120':entry.press('Enter')
            expect(entry).to_have_value('100');expect(note).to_contain_text('เงินไม่พอ')
            entry.fill('120');entry.press('Enter')
            expect(entry).to_have_value('100');expect(note).to_contain_text('ซื้อได้สูงสุด 100 ชิ้น')
            expect(total).to_contain_text('900' if mode=='discount' else '1,000')
            expect(buy).to_be_enabled()
            check(charges==0,'Enter normalizes affordable maximum, not a purchase')
            (buy.tap if mobile else buy.click)()
            expect(page.locator('.panel-feedback')).to_be_visible(timeout=15000)
            check(charges==1 and saved['gold']==0 and saved['seedInventory']['turnip-lv1']==104,'confirmed maximum exact debit with '+('10% discount' if mode=='discount' else 'ordinary price'))
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
