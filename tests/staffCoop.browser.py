"""Local mock-only staff warp regression. Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174.
Usage: python tests/staffWalk.browser.py (Python Playwright, Chromium).
Optionally set ADMIN_TEST_CHROMIUM to Chromium executable. Never runs against production.
"""
import base64,json,os,time,copy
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
        reqs=[]; subscriptions=[]; sockets={};errors=[];saved=dict(original); room_open=False; staff=hosting; target_online=True; peer_saved=copy.deepcopy(original);peer_saved.update(harvestInventory={'egg':5,'wing01':2},seedInventory={'turnip-lv1':7},hoeCharges={'stone':3}); adjusts=[];broadcast_positions=[];presence_messages=[]
        def handler(route):
            global saved,room_open,target_online,peer_saved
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
            elif path=='/rest/v1/farms':body={'snapshot':peer_saved if friend in url else saved}
            elif path=='/rest/v1/farm_removed_accounts':body=None
            elif path=='/rest/v1/coop_rooms':
                if method=='GET':body={'owner_id':uid} if room_open else None
                elif method=='POST':room_open=True
                elif method=='DELETE':room_open=False
            elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
            elif path=='/rest/v1/rpc/coop_growth_percent':body=20
            elif path=='/rest/v1/rpc/farm_is_staff':body=staff
            elif path=='/rest/v1/rpc/farm_staff_roster':
                body=[{'id':friend,'name':'farmer','online':target_online,'warpable':target_online,'coopWarpable':target_online},{'id':'33333333-3333-4333-8333-333333333333','name':'offline','online':False,'warpable':False},{'id':'44444444-4444-4444-8444-444444444444','name':'closed','online':True,'warpable':True,'coopWarpable':False}]
            elif path=='/rest/v1/rpc/farm_observe':
                t=json.loads(req.post_data or '{}').get('target')
                body=[{'id':t,'name':'farmer' if t==friend else 'offline','online':t==friend and target_online,'gold':777,'outfit':'owner-monk','items':peer_saved['harvestInventory'],'seeds':peer_saved['seedInventory'],'hoes':peer_saved['hoeCharges']}]
            elif path=='/rest/v1/rpc/farm_staff_coop_target':
                assert staff
                body={'map':friend,'name':'farmer','x':512,'y':410}
            elif path=='/rest/v1/rpc/farm_adjust_item':
                args=json.loads(req.post_data);assert staff and args['target']==friend
                group,item=args['item'].split(':');delta=args['delta'];inv=peer_saved[{'seed':'seedInventory','item':'harvestInventory','hoe':'hoeCharges'}[group]]
                inv[item]=inv.get(item,0)+delta;adjusts.append((args['item'],delta))
            elif path=='/rest/v1/rpc/coop_act':
                args=json.loads(req.post_data);assert staff and args['target']==friend and args['action']=='hoe'
                peer_saved['plots']=[{'col':args['tile_col'],'row':args['tile_row'],'tilled':True,'tilledBy':uid,'plantedAt':None,'wateredAt':None}]
                body={'actor':copy.deepcopy(saved),'plots':peer_saved['plots'],'plotRevision':1}
            elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
            elif path=='/rest/v1/rpc/farm_staff_walk':
                args=json.loads(req.post_data or '{}')
                if not target_online:return route.fulfill(status=400,headers=headers,body=json.dumps({'message':'Player offline or not in game','code':'P0001'}))
                body={'id':friend,'map':friend,'name':'farmer','x':900,'y':320,'revision':'r1','state':None if args.get('p_revision')=='r1' else {'plots':[],'houseLevel':2},'peers':[{'id':friend,'name':'farmer','x':900,'y':320}]}
            elif path=='/rest/v1/rpc/farm_publish_presence_with_staff':body=[]

            elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
            elif path=='/rest/v1/friend_requests':body=[]
            elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
            elif path=='/rest/v1/rpc/coop_join':
                assert staff and json.loads(req.post_data)['target']==friend
            elif path=='/rest/v1/rpc/coop_touch' or path=='/rest/v1/rpc/coop_leave':body=None
            elif path.startswith('/rest/v1/rpc/'):body=None
            elif path.startswith('/rest/v1/'):body=[]
            else:print('unhandled',path,method)
            route.fulfill(status=200,headers=headers,body=json.dumps(body))
        page.route('https://mock.invalid/**',handler)
        def ws(socket):
            def incoming(raw):
                if isinstance(raw,bytes):
                    if raw[0]!=3:return
                    jl,rl,tl,el,ml=raw[1:6];offset=7+jl+rl+tl
                    event=raw[offset:offset+el].decode();offset+=el+ml
                    if event=='position':broadcast_positions.append(json.loads(raw[offset:].decode()))
                    return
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
                    if event=='broadcast' and payload.get('event')=='position':broadcast_positions.append(payload['payload'])
                    if event=='presence' and topic=='realtime:coop-'+friend:presence_messages.append(payload.get('event'))
                    socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
            socket.on_message(incoming)
        page.route_web_socket('wss://mock.invalid/**',ws)
        page.on('pageerror',lambda e:errors.append(str(e)))
        def expose(route):
            response=route.fetch();route.fulfill(response=response,body=response.text()+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
        page.route('**/src/startGame.ts*',expose)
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
            click_farm_menu(page,'staff')
            roster=page.locator('.staff-player-list')
            roster.wait_for()
            check(roster.locator('button').count()==3,'staff sees open, closed and offline players')
            roster.get_by_role('button',name='O offline ออฟไลน์').click()
            check(page.get_by_role('button',name='ผู้เล่นไม่พร้อมเข้าร่วม',exact=True).is_disabled(),'offline join disabled')
            roster.locator('[data-staff-player="44444444-4444-4444-8444-444444444444"]').click()
            expect(page.get_by_role('button',name='ฟาร์มยังไม่เปิด Co-op')).to_be_disabled()
            check(page.get_by_role('button',name='วาร์ปไปหา',exact=True).count()==0,'closed farm does not expose old traversal')
            page.get_by_label('ค้นหาชื่อผู้เล่น').fill('farmer')
            check(roster.locator('button').count()==1,'search filters by player name')
            check(not page.get_by_role('button',name='เข้าร่วม Co-op',exact=True).is_disabled(),'online non-friend Co-op enabled')
            page.wait_for_timeout(1000)
            os.makedirs('work/staff-screens',exist_ok=True)
            page.screenshot(path=f'work/staff-screens/roster-{width}.png')
            # Search actual item grid in roster, add 3 then remove 2.
            grid=page.locator('.staff-item-grid')
            expect(grid).to_be_visible()
            page.get_by_role('searchbox',name='ค้นหาไอเทม').fill('turnip-lv1')
            card=grid.locator('[data-staff-item="seed:turnip-lv1"]')
            expect(card).to_contain_text('7')
            card.click();page.get_by_label('จำนวน',exact=True).fill('3')
            page.locator('.staff-items > button[value="1"]').click()
            expect(card).to_contain_text('10')
            page.get_by_label('จำนวน',exact=True).fill('2')
            page.locator('.staff-items > button[value="-1"]').click()
            expect(card).to_contain_text('8')
            page.get_by_label('จำนวน',exact=True).fill('9999')
            expect(page.locator('.staff-items > button[value="-1"]')).to_be_disabled()
            page.screenshot(path=f'work/staff-screens/target-grid-{width}.png')
            # The new normal Co-op access works with zero accepted requests.
            page.get_by_role('button',name='เข้าร่วม Co-op',exact=True).click()
            expect(page.locator('#coop-location')).to_be_visible(timeout=15000)
            expect(page.locator('#coop-location-name')).to_contain_text('farmer')
            check(not page.locator('body').evaluate("el=>el.classList.contains('staff-visiting')"),'normal Co-op mode, not read-only walker')
            check(any(path.endswith('/coop_join') for _,path,_ in reqs),'membership RPC joins non-friend normal room')
            page.wait_for_timeout(1200)
            # Real mock peer broadcast; click visible actual Phaser sprite.
            sock,join,_=sockets['realtime:coop-'+friend]
            sock.send(json.dumps([join,None,'realtime:coop-'+friend,'presence_state',{friend:{'metas':[{'phx_ref':'peer','playerId':friend}]}}]))
            sock.send(json.dumps([join,None,'realtime:coop-'+friend,'broadcast',{'event':'position','payload':{'id':friend,'name':'farmer','x':565,'y':410,'outfit':'gardener-man','hidden':False},'type':'broadcast'}]))
            page.wait_for_function("window.testFarm().peers.has('"+friend+"')")
            page.wait_for_timeout(300)
            point=page.evaluate("id=>{const s=testFarm(),peer=s.peers.get(id),c=s.cameras.main;return [(peer.x-c.worldView.x)*c.zoom,(peer.y-16-c.worldView.y)*c.zoom]}",friend)
            (page.touchscreen.tap if width<500 else page.mouse.click)(*point)
            expect(page.locator('.staff-profile')).to_be_visible(timeout=15000)
            expect(page.locator('.staff-profile')).to_contain_text('farmer')
            page.get_by_role('searchbox',name='ค้นหาไอเทม').fill('egg')
            card=page.locator('[data-staff-item="item:egg"]');card.click()
            expect(card).to_contain_text('5')
            page.get_by_label('จำนวน',exact=True).fill('1')
            page.locator('.staff-items > button[value="1"]').click();expect(card).to_contain_text('6')
            check(adjusts==[('seed:turnip-lv1',3),('seed:turnip-lv1',-2),('item:egg',1)],'same visual grid for roster and clicked player')
            page.screenshot(path=f'work/staff-screens/coop-clicked-grid-{width}.png')
            # Toggle hide in real staff menu, verify outbound visible/hidden broadcasts.
            page.locator('.staff-visibility-toggle input').check()
            page.wait_for_timeout(350)
            check(any(d.get('hidden') is True for d in broadcast_positions),'hidden staff sends hide snapshot')
            check(presence_messages[-1]=='untrack','hidden staff removes presence metadata')
            hidden_count=len(broadcast_positions);page.wait_for_timeout(450);check(len(broadcast_positions)==hidden_count,'no repeated hidden identity broadcasts')
            page.locator('.staff-visibility-toggle input').uncheck()
            page.wait_for_timeout(350)
            check(broadcast_positions[-1].get('hidden') is not True,'visible staff resumes avatar snapshot')
            check(presence_messages[-1]=='track','visible staff restores presence')
            page.locator('#shop-close').click();page.wait_for_timeout(250)
            # Real plot click, ordinary Co-op action RPC and response.
            point=page.evaluate("async()=>{const s=testFarm(),c=s.cameras.main,{plotPoint}=await import('/src/world/gardenLayout.ts'),p=plotPoint(12,10);return [(p.x-c.worldView.x)*c.zoom,(p.y-c.worldView.y)*c.zoom]}")
            page.locator('[data-tool=hoe]').click()
            check(page.evaluate('([x,y])=>document.elementFromPoint(x,y)?.tagName==="CANVAS"',point),'actual plot is visible above mobile controls')
            (page.touchscreen.tap if width<500 else page.mouse.click)(*point)
            page.wait_for_function("testFarm().farm.get(12,10)?.tilled===true",timeout=10000)
            check(any(path.endswith('/coop_act') for _,path,_ in reqs),'staff uses actual normal Co-op till action')
            page.screenshot(path=f'work/staff-screens/full-coop-{width}.png')
            page.locator('#coop-return').click()
            expect(page.locator('#coop-location')).to_be_hidden(timeout=15000)
            check(saved['gold']==999 and saved['plots']==[] and saved['seedInventory']['turnip-lv1']==4,'return saves never copy host plots into staff farm')
        check(not errors,'no browser errors '+str(errors))
        page.close()
    browser.close()
