"""Player feedback form and admin inbox via real login against mock API."""
import asyncio,base64,copy,json,os,time
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect
from urllib.parse import urlparse,parse_qs
url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4201/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
ids={name:f'{i:08d}-1111-4111-8111-111111111111' for i,name in enumerate(['friend','accepted','incoming','race','failure'],2)}
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def record(sender,recipient,status='pending'):
    return {'id':'00000000-0000-4000-8000-00000000000'+str(len(sender)%10),'sender_id':sender,'recipient_id':recipient,'status':status}
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1280,800),(390,844)]:
            relations=[record(me,ids['accepted'],'accepted'),record(ids['incoming'],me)]
            posts=[];errors=[];admin=False;sent=[];reports=[];fail=True
            saved={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'harvest','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
            page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
            async def handler(route):
                req=route.request;method=req.method;parsed=urlparse(req.url);path=parsed.path;query=parse_qs(parsed.query)
                headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
                if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
                body=None;status=200
                if path=='/auth/v1/token':body=session
                elif path=='/auth/v1/user':body=user
                elif path=='/rest/v1/profiles':
                    uname=query.get('username',[''])[0].removeprefix('eq.')
                    if uname:
                        i=me if uname=='tester' else ids.get(uname)
                        body={'id':i,'username':uname} if i else None
                    elif query.get('id',[''])[0].startswith('in.'):
                        body=[{'id':i,'username':n} for n,i in ids.items()]
                    else:body={'id':me,'is_admin':admin,'username':'tester','created_at':'2026-12-01T00:00:00Z'}
                elif path=='/rest/v1/player_feedback':
                    if method=='POST':
                        item=json.loads(req.post_data);sent.append(item)
                        if len(sent)==1: status=400;body={'message':'Feedback rate limit','code':'P0001'}
                        else:
                            reports.append(dict(item,id='123',status='new',created_at='2026-12-27T05:00:00Z',profiles={'username':'tester'}));status=201
                    elif method=='PATCH':
                        reports[0]['status']=json.loads(req.post_data)['status'];body={'id':'123','status':reports[0]['status']}
                    else:
                        body=[r for r in reports if not query.get('status') or r['status']==query['status'][0].removeprefix('eq.')]
                elif path=='/rest/v1/rpc/admin_farm_dashboard':body={'total':0,'gold':0,'levelled':0,'days':[],'players':[]}
                elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
                elif path=='/rest/v1/farm_removed_accounts':body=None
                elif path=='/rest/v1/coop_rooms':body=None
                elif path=='/rest/v1/rpc/save_game_farm':body=None
                elif path=='/rest/v1/friend_requests':
                    if method=='POST':
                        item=json.loads(req.post_data);other=item['recipient_id'];posts.append(other)
                        await asyncio.sleep(.35)
                        if other==ids['failure']:status=500;body={'code':'XX000','message':'server failed'}
                        elif other==ids['race']:
                            relations.append(record(me,other));status=409;body={'code':'23505','message':'duplicate key'}
                        else:relations.append(record(me,other));status=201
                    elif query.get('or',[''])[0].startswith('(and('):
                        filt=query['or'][0];body=[r for r in relations if r['sender_id'] in filt and r['recipient_id'] in filt]
                    elif 'status' in query:
                        body=[r for r in relations if r['status']==query['status'][0].removeprefix('eq.')]
                    else:body=relations
                elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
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
                        socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
                    elif event in ('heartbeat','phx_leave','presence','broadcast'):
                        socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
                socket.on_message(incoming)
            await page.route_web_socket('wss://mock.invalid/**',ws)
            page.on('pageerror',lambda e:errors.append(str(e)))
            await page.goto(url)
            await page.locator('#gate-username').fill('tester')
            await page.locator('#gate-password').fill('fakepass123')
            await page.locator('#login-submit').click()
            await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
            await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
            await expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
            await aclick_farm_menu(page,'account')

            await page.locator('#player-feedback-open').click()
            dialog=page.locator('#player-feedback-dialog')
            await expect(dialog).to_be_visible()
            await dialog.locator('select').select_option('idea')
            await dialog.locator('input').fill('ทดสอบ <img>')
            await dialog.locator('textarea').fill('รายละเอียดปัญหาที่พบในฟาร์ม')
            await dialog.locator('button[type=submit]').click()
            await expect(dialog.locator('[data-result]')).to_contain_text('ส่งเรื่องบ่อยเกินไป')
            await expect(dialog.locator('input')).to_have_value('ทดสอบ <img>')
            await dialog.locator('button[type=submit]').click()
            await expect(dialog.locator('[data-result]')).to_contain_text('ส่งเรื่องถึงผู้ดูแลเรียบร้อยแล้ว')
            assert len(reports)==1 and len(sent)==2
            assert set(sent[-1])=={'category','title','details'}
            assert await dialog.evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
            await dialog.locator('[data-close]').click()
            await expect(dialog).not_to_be_visible()
            await page.close()
            admin=True
            page=await browser.new_page(viewport={'width':width,'height':height})
            await page.route('https://mock.invalid/**',handler)
            await page.route_web_socket('wss://mock.invalid/**',ws)
            page.on('pageerror',lambda e:errors.append(str(e)))
            await page.goto(url)
            await page.locator('#gate-username').fill('tester')
            await page.locator('#gate-password').fill('fakepass123')
            await page.locator('#login-submit').click()
            await page.locator('#admin-dashboard:not([hidden])').wait_for(timeout=20000)
            if width<500:await page.locator('.admin-mobile-nav select').select_option('feedback')
            else:await page.locator('nav button[data-page=feedback]').click()
            card=page.locator('.feedback-inbox-card')
            await expect(card.locator('h2')).to_have_text('ทดสอบ <img>')
            await expect(card.locator('[data-meta]')).to_contain_text('tester')
            assert await card.locator('img').count()==0
            await card.locator('select').select_option('in_progress')
            await expect(card.locator('[data-status]')).to_have_text('บันทึกแล้ว')
            assert reports[0]['status']=='in_progress'
            await page.locator('.feedback-filter select').select_option('new')
            await expect(page.locator('[data-feedback-result]')).to_contain_text('ยังไม่มีความคิดเห็น')
            assert await page.locator('.admin-workspace').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
            assert not errors,errors
            await page.close()
            print('PASS: feedback player error/retry/submit + admin view/status/filter on',width,height,flush=True)
        await browser.close()
asyncio.run(main())
