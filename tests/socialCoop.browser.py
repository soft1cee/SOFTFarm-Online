"""Actual game account UI: mock-only Co-op toggle and Friends overview.
Run with local Vite configured for https://mock.invalid. Never live data.
"""
import asyncio,base64,copy,json,os,re,time
from urllib.parse import urlparse,parse_qs
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4202/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
ids={name:f'{i:08d}-1111-4111-8111-111111111111' for i,name in enumerate(['alice','bob','cara','dave','erin'],2)}
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def record(i,sender,recipient,status):
    return {'id':f'{i:08d}-2222-4222-8222-222222222222','sender_id':sender,'recipient_id':recipient,'status':status}
def check(condition,label):
    assert condition,label
    print('PASS:',label,flush=True)
def color(values,kind):
    for v in values:
        nums=re.findall(r'[\d.]+',v)
        if len(nums)<3:continue
        r,g,b=map(float,nums[:3])
        if len(nums)>3 and float(nums[3])<.2:continue
        if kind=='red' and r>g*1.22 and r>b*1.13:return True
        if kind=='green' and g>r*1.12 and g>b*1.06:return True
    return False
async def run(browser,width,height):
    relations=[record(1,ids['alice'],me,'pending'),record(2,me,ids['bob'],'pending'),record(3,me,ids['cara'],'accepted'),record(4,ids['dave'],me,'accepted')]
    room_open=False; fail_next=False; accept_fail_once=True; writes=[]; joins=[]; leaves=[]; errors=[]; requests=[]; sockets={}
    saved={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'harvest','adminRevision':0,'plotRevision':2,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
    async def handler(route):
        nonlocal room_open,fail_next,accept_fail_once,saved
        req=route.request;method=req.method;parsed=urlparse(req.url);path=parsed.path;query=parse_qs(parsed.query)
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        requests.append((method,path,query))
        body=None;status=200
        if path=='/auth/v1/token':body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/rest/v1/profiles':
            filt=query.get('id',[''])[0]
            if filt.startswith('in.'):body=[{'id':i,'username':n} for n,i in ids.items() if i in filt]
            elif filt.startswith('eq.') and filt[3:] in ids.values():body=next({'id':i,'username':n} for n,i in ids.items() if i==filt[3:])
            else:body={'id':me,'is_admin':False,'username':'tester','created_at':'2026-12-01T00:00:00Z'}
        elif path=='/rest/v1/farms':
            body={'snapshot':copy.deepcopy(saved)}
            if query.get('owner_id',[''])[0]=='eq.'+ids['cara']:
                body['snapshot']['plotRevision']=55
        elif path=='/rest/v1/farm_removed_accounts':body=None
        elif path=='/rest/v1/coop_rooms':
            if method=='GET':
                filt=query.get('owner_id',[''])[0]
                if filt.startswith('in.'):body=[{'owner_id':ids['cara']}] if ids['cara'] in filt else []
                else:body={'owner_id':me} if room_open else None
            elif method in ('POST','DELETE'):
                writes.append(method)
                await asyncio.sleep(.7)
                if fail_next:
                    fail_next=False;status=500;body={'code':'XX000','message':'mock connection failure'}
                else:room_open=(method=='POST')
        elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
        elif path=='/rest/v1/friend_requests':
            if method=='PATCH':
                filt=query.get('id',[''])[0].removeprefix('eq.')
                if accept_fail_once:accept_fail_once=False;body=None
                else:
                    for row in relations:
                        if row['id']==filt:row['status']='accepted';body={'id':row['id'],'status':'accepted'}
            elif method=='GET':
                body=copy.deepcopy(relations)
                if 'id' in query:body=next((r for r in body if r['id']==query['id'][0].removeprefix('eq.')),None)
                elif 'status' in query:body=[r for r in body if r['status']==query['status'][0].removeprefix('eq.')]
        elif path=='/rest/v1/rpc/coop_join':
            a=json.loads(req.post_data);joins.append(a['target'])
            assert a['target']==ids['cara'],a
        elif path=='/rest/v1/rpc/coop_leave':
            a=json.loads(req.post_data);leaves.append(a['target'])
            assert a['target']==ids['cara'],a
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/coop_growth_percent':body=20
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        await route.fulfill(status=status,headers=headers,body=json.dumps(body))
    await page.route('https://mock.invalid/**',handler)
    def ws(socket):
        def incoming(raw):
            if not isinstance(raw,str):return
            try:d=json.loads(raw)
            except:return
            if not isinstance(d,list):return
            join,ref,topic,event,payload=d
            if event=='phx_join':
                changes=payload.get('config',{}).get('postgres_changes',[])
                sockets[topic]=(socket,join,changes)
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
                if topic.startswith('realtime:coop-'):socket.send(json.dumps([join,None,topic,'presence_state',{}]))
            elif event in ('heartbeat','phx_leave','presence','broadcast'):
                socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
        socket.on_message(incoming)
    await page.route_web_socket('wss://mock.invalid/**',ws)
    page.on('pageerror',lambda e:errors.append(str(e)))
    async def ready(login=True):
        if login:
            await page.locator('#gate-username').fill('tester')
            await page.locator('#gate-password').fill('fakepass123')
            await page.locator('#login-submit').click()
        await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
        await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        await expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
    await page.goto(url);await ready()
    async def account(tab):
        if not await page.locator('#account-modal').is_visible():
            await aclick_farm_menu(page,'account')
        await page.locator('.account-tabs [data-tab='+tab+']').click()
    toggle=page.locator('#coop-toggle')
    leave=page.locator('#coop-leave')
    async def colors():
        return await toggle.evaluate("""el=>[el,...el.querySelectorAll('*')].flatMap(x=>[getComputedStyle(x),getComputedStyle(x,'::before'),getComputedStyle(x,'::after')].flatMap(s=>[s.backgroundColor,s.borderColor,s.color]))""")
    async def state(on):
        await expect(toggle).to_be_visible(timeout=12000)
        await expect(toggle).to_have_attribute('role','switch')
        await expect(toggle).to_have_attribute('aria-checked','true' if on else 'false')
        await expect(toggle).to_be_enabled(timeout=12000)
        check(color(await colors(),'green' if on else 'red'),'switch color '+('green/open' if on else 'red/closed'))
    await account('coop')
    await state(False)
    if os.environ.get('SOCIAL_TEST_SCREENSHOTS'):await page.screenshot(path=os.path.join(os.environ['SOCIAL_TEST_SCREENSHOTS'],f'coop-closed-{width}.png'))
    await expect(leave).to_be_hidden()
    check(await toggle.count()==1,'one accessible Co-op control')
    # A genuine failure must never turn the UI green.
    fail_next=True
    await toggle.click();await expect(toggle).to_be_disabled()
    await toggle.evaluate('(el)=>el.click()')
    await expect(page.locator('#coop-retry')).to_be_visible(timeout=10000)
    await expect(toggle).to_be_disabled()
    await page.locator('#coop-retry').click();await state(False)
    check(writes==['POST'] and not room_open,'failed open leaves state closed and sends only once')
    # A successful toggle waits for server acknowledgment before displaying open.
    await toggle.click();await expect(toggle).to_be_disabled()
    await toggle.evaluate('(el)=>el.click()')
    await state(True)
    check(writes==['POST','POST'] and room_open,'one successful open despite double input')
    if os.environ.get('SOCIAL_TEST_SCREENSHOTS'):await page.screenshot(path=os.path.join(os.environ['SOCIAL_TEST_SCREENSHOTS'],f'coop-open-{width}.png'))
    # Re-login/reload must derive state from authoritative ownRoom, not CSS defaults.
    await page.reload();await ready(False);await account('coop');await state(True)
    check(writes==['POST','POST'],'reload recovers open state, does not write room')
    fail_next=True
    await toggle.click();await expect(toggle).to_be_disabled()
    await toggle.evaluate('(el)=>el.click()')
    await expect(page.locator('#coop-retry')).to_be_visible(timeout=10000)
    await expect(toggle).to_be_disabled()
    await page.locator('#coop-retry').click();await state(True)
    check(writes[-1]=='DELETE' and room_open,'failed close leaves switch open')
    await toggle.click();await expect(toggle).to_be_disabled()
    await toggle.evaluate('(el)=>el.click()');await state(False)
    check(writes==['POST','POST','DELETE','DELETE'] and not room_open,'one successful close despite double input')
    await account('friends')
    incoming=page.locator('[data-friend-group=incoming]')
    outgoing=page.locator('[data-friend-group=outgoing]')
    accepted=page.locator('[data-friend-group=accepted]')
    await expect(incoming).to_contain_text('alice',timeout=10000)
    await expect(outgoing).to_contain_text('bob')
    await expect(accepted).to_contain_text('cara')
    await expect(accepted).to_contain_text('dave')
    check((await incoming.locator('[data-friend-id]').count())==1 and (await outgoing.locator('[data-friend-id]').count())==1 and (await accepted.locator('[data-friend-id]').count())==2,'incoming/outgoing/accepted are distinct sections')
    cara=accepted.locator('[data-friend-id="'+ids['cara']+'"]')
    dave=accepted.locator('[data-friend-id="'+ids['dave']+'"]')
    enter=cara.locator('[data-action=visit-friend]')
    await expect(enter).to_be_enabled()
    dave_enter=dave.locator('[data-action=visit-friend]')
    check(await dave_enter.count()==0 or await dave_enter.is_disabled(),'closed friend cannot submit join')
    check('เปิด' in await cara.inner_text() and 'ปิด' in await dave.inner_text(),'open and closed friend states explained')
    # No horizontal overflow on mobile or desktop.
    modal=page.locator('#account-modal .account-card')
    bounds=await modal.bounding_box()
    check(bounds and bounds['x']>=-1 and bounds['x']+bounds['width']<=width+1,'account modal fits viewport')
    check(await modal.evaluate('el=>el.scrollWidth<=el.clientWidth+2'),'account modal no horizontal overflow')
    if os.environ.get('SOCIAL_TEST_SCREENSHOTS'):await page.screenshot(path=os.path.join(os.environ['SOCIAL_TEST_SCREENSHOTS'],f'friends-{width}.png'))
    await page.locator('#account-close').click()
    await expect(page.locator('#account-modal')).to_be_hidden()
    async def relation_event(row,event,filter_field):
        # Use real Supabase Realtime payload shape and subscribed binding ID.
        match=next(((topic,socket,join,idx+1) for topic,(socket,join,changes) in sockets.items()
            for idx,c in enumerate(changes) if c.get('table')=='friend_requests' and c.get('filter')==filter_field+'=eq.'+me and c.get('event') in (event,'*')),None)
        assert match,('missing friend notification subscription',filter_field,event)
        topic,socket,join,binding=match
        data={'schema':'public','table':'friend_requests','commit_timestamp':'2026-12-27T12:00:00Z','type':event,'errors':None,
            'columns':[{'name':'id','type':'uuid'},{'name':'sender_id','type':'uuid'},{'name':'recipient_id','type':'uuid'},{'name':'status','type':'text'}],
            'record':copy.deepcopy(row),'old_record':dict(row,status='pending') if event=='UPDATE' else {}}
        socket.send(json.dumps([join,None,topic,'postgres_changes',{'ids':[binding],'data':data}]))
    accepted_row=next(row for row in relations if row['recipient_id']==ids['bob'])
    accepted_row['status']='accepted'
    await relation_event(accepted_row,'UPDATE','sender_id');await relation_event(accepted_row,'UPDATE','sender_id')
    notice=page.locator('#item-notices > *').filter(has_text=re.compile('bob|ตอบรับคำขอเป็นเพื่อนแล้ว'))
    await expect(notice).to_have_count(1,timeout=4000)
    await page.wait_for_timeout(400)
    check(await notice.count()==1,'duplicate accepted friend events show only one bottom-right notification while account closed')
    if os.environ.get('SOCIAL_TEST_SCREENSHOTS'):await page.screenshot(path=os.path.join(os.environ['SOCIAL_TEST_SCREENSHOTS'],f'friend-accepted-{width}.png'))
    incoming_row=record(5,ids['erin'],me,'pending');relations.append(incoming_row)
    await relation_event(incoming_row,'INSERT','recipient_id');await relation_event(incoming_row,'INSERT','recipient_id')
    incoming_notice=page.locator('#item-notices > *').filter(has_text=re.compile('erin|คำขอเป็นเพื่อนใหม่'))
    await expect(incoming_notice).to_have_count(1,timeout=4000)
    await page.wait_for_timeout(300)
    check(await incoming_notice.count()==1,'duplicate incoming friend events show one notification')
    await account('friends')
    await expect(accepted).to_contain_text('bob',timeout=10000)
    await expect(incoming).to_contain_text('erin',timeout=10000)
    await expect(outgoing).not_to_contain_text('bob')
    alice_row=incoming.locator('[data-friend-id="'+ids['alice']+'"]')
    await alice_row.locator('button').click()
    await expect(page.locator('#friend-feedback strong')).to_have_text('รับคำขอไม่สำเร็จ',timeout=10000)
    await expect(alice_row.locator('button')).to_be_enabled()
    await expect(incoming).to_contain_text('alice')
    await expect(accepted).not_to_contain_text('alice')
    check(next(r for r in relations if r['sender_id']==ids['alice'])['status']=='pending','zero-row acceptance does not falsely confirm friendship')
    await alice_row.locator('button').click()
    await expect(accepted).to_contain_text('alice',timeout=10000)
    await expect(incoming).not_to_contain_text('alice')
    check(len([r for r in requests if r[0]=='PATCH' and r[1]=='/rest/v1/friend_requests'])==2,'one failed accept then one successful accept, no duplicate mutation')
    await enter.click()
    await expect(page.locator('#coop-location-name')).to_contain_text('cara',timeout=15000)
    check(joins==[ids['cara']],'join open friend exactly once')
    await account('coop')
    await expect(toggle).to_be_hidden()
    await expect(leave).to_be_visible()
    check(not room_open,'guest view cannot accidentally toggle own room')
    await leave.click()
    await expect(page.locator('#coop-location')).to_be_hidden(timeout=15000)
    await account('coop');await state(False)
    check(leaves==[ids['cara']] and writes==['POST','POST','DELETE','DELETE'],'leave friend returns to own unchanged closed room')
    check(saved['gold']==999 and saved['seedInventory']['turnip-lv1']==4,'player resources unchanged')
    check(not errors,'no browser errors '+str(errors))
    print(f'PASS {width}x{height}: Friends and Co-op state, errors, responsive, no duplicates',flush=True)
    await page.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1280,800),(390,844)]:await run(browser,width,height)
        await browser.close()
asyncio.run(main())
