"""Browser regression test, mocked local API only.
Run VITE_SUPABASE_URL=https://mock.invalid VITE_SUPABASE_PUBLISHABLE_KEY=mock-key pnpm dev --host 127.0.0.1 --port 4174
Then python tests/adminDashboard.browser.py (requires Python Playwright with Chromium).
Optional ADMIN_TEST_CHROMIUM overrides the browser executable.
"""
import json,base64,time,os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'admin@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
players=[{'id':'22222222-2222-4222-8222-222222222222','username':'alice','staff':True,'created_at':'2026-12-21','banned_until':None,'snapshot':{'gold':450,'level':3,'houseLevel':2}}, {'id':'33333333-3333-4333-8333-333333333333','username':'bob','staff':False,'created_at':'2026-12-21','banned_until':'2099-01-01','snapshot':{'gold':75,'level':1}}]
prices=[{'key':k,'price':i*100} for i,k in enumerate(['house-2','house-3','house-4','house-5','character-owner-man','character-owner-woman','character-owner-moonfox','character-owner-mushroom','character-owner-starlight','character-owner-catroyal','crop-thief-potato','crop-thief-carrot','crop-thief-turnip','crop-thief-tomato','crop-thief-pumpkin','fish-carp','fish-snakehead','fish-tilapia','wooden-rod','fishing-bait'],1)]
events=[{'id':1,'player_id':players[0]['id'],'username':'alice','event_type':'online','reason':'connected','occurred_at':'2026-12-26T05:00:00Z'},{'id':2,'player_id':players[1]['id'],'username':'bob','event_type':'offline','reason':'timeout','occurred_at':'2026-12-26T05:10:00Z'}]
online=[{'id':players[0]['id'],'username':'alice','online_since':'2026-12-26T05:00:00Z','is_admin':False}]
reqs=[]
errors=[]
def handler(route):
    req=route.request; path=req.url.split('mock.invalid')[-1].split('?')[0]; method=req.method
    reqs.append((method,path,req.post_data))
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
    if method=='OPTIONS': return route.fulfill(status=204,headers=headers)
    body=None
    if path=='/auth/v1/token':body=session
    elif path=='/auth/v1/user':body=user
    elif path=='/auth/v1/logout':return route.fulfill(status=204,headers=headers)
    elif path=='/rest/v1/profiles':body={'is_admin':True}
    elif path=='/rest/v1/farm_removed_accounts':body=None
    elif path=='/rest/v1/rpc/admin_farm_dashboard':
        q=json.loads(req.post_data or '{}');body={'total':27,'gold':123456,'levelled':11,'days':[{'day':'2026-12-'+str(20+i),'count':i} for i in range(7)],'players':[x for x in players if q.get('search','').lower() in x['username']]}
    elif path=='/rest/v1/rpc/farm_online_snapshot':body={'online':online,'events':events}
    elif path=='/rest/v1/farm_upgrade_settings':
        if method=='GET':body=[row for row in prices if row['key']!='character-owner-catroyal']
        elif method=='POST':
            body=json.loads(req.post_data);assert (body['key'],body['price']) in [('character-owner-catroyal',23456),('fashion-gacha',321),('house-6',12345)]
        else:body=None
    elif path=='/rest/v1/rpc/admin_adjust_player_gold':body=550
    elif path in ['/rest/v1/crop_level_settings','/rest/v1/animal_settings','/rest/v1/hoe_settings','/rest/v1/item_sale_settings']:body=[] if method=='GET' else None
    elif '/rpc/' in path:body=None
    else:print('UNEXPECTED',path,method)
    route.fulfill(status=200,headers=headers,body=json.dumps(body))
def check(cond,msg):
    assert cond,msg
    print('PASS:',msg,flush=True)
base_url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4174/')
assert urlparse(base_url).hostname in ('127.0.0.1','localhost'), 'Never run this mocked test against production'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900})
    page.route('https://mock.invalid/**',handler)
    def ws(socket):
        def incoming(raw):
            data=json.loads(raw)
            if isinstance(data,list):
                join,ref,topic,event,payload=data
                response={'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(payload.get('config',{}).get('postgres_changes',[]))]}
                if event in ('phx_join','heartbeat','phx_leave'):
                    socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':response}]))
            elif data.get('event') in ('phx_join','heartbeat','phx_leave'):
                socket.send(json.dumps({'topic':data['topic'],'event':'phx_reply','payload':{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(data['payload'].get('config',{}).get('postgres_changes',[]))]}},'ref':data['ref'],'join_ref':data.get('join_ref')}))
        socket.on_message(incoming)
    page.route_web_socket('wss://mock.invalid/**',ws)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(base_url)
    page.locator('#gate-username').fill('testadmin');page.locator('#gate-password').fill('fakepass123')
    page.locator('#login-submit').click()
    page.locator('#admin-dashboard:not([hidden])').wait_for(timeout=15000)
    page.locator('.admin-metrics strong').first.wait_for()
    version=json.load(open('package.json',encoding='utf-8'))['version']
    release=page.locator('.admin-release')
    check(release.get_attribute('data-version')==version and ('v'+version) in page.locator('.admin-brand small').inner_text(),'dashboard and packaged app version match')
    check(release.locator('button').is_visible(),'new release notice visible')
    release.locator('button').click()
    check(not release.locator('button').is_visible() and page.evaluate("localStorage.getItem('softfarm.admin.release.seen')")==release.get_attribute('data-release-id'),'release acknowledgement local only')
    check(page.locator('.admin-metrics strong').count()==4,'overview loads four accurate metrics via actual login entry')
    page.locator('#admin-tools form').first.wait_for(state='attached')
    page.wait_for_timeout(400)
    page.screenshot(path='/tmp/admin-overview-desktop.png')
    pages=['overview','online','players','crops','tools','animals','fishing','houses','characters','fashion']
    def nav(name):
        page.locator('nav button[data-page="'+name+'"]').click()
        check(page.locator('.admin-page:not([hidden])').count()==1,'desktop only one visible page: '+name)
    for name in pages:
        nav(name)
        if name=='online':
            page.locator('[data-online-list] .admin-online-row').first.wait_for()
            check(page.locator('[data-online-count]').inner_text()=='1','online count is correct')
            page.locator('[data-online-list] .admin-online-row').first.wait_for()
            page.locator('[data-online-search]').fill('bob')
            check(page.locator('[data-online-list] .admin-online-row').count()==0 and page.locator('[data-log-list] .admin-online-log').count()==1,'shared search filters both online roster and logs')
            page.locator('[data-log-type]').select_option('online');check(page.locator('[data-log-list] .admin-online-log').count()==0,'log type filter')
        elif name=='players':
            page.locator('.admin-player-row').first.wait_for()
            page.locator('.admin-player-manager input[type=search]').fill('alice')
            page.wait_for_timeout(450)
            check(page.locator('.admin-player-row').count()==1,'player search')
            page.locator('.admin-player-row button').click()
            check(page.locator('.admin-player-editor h2').inner_text()=='alice','player editor opens with selected username')
            check(page.locator('.admin-danger-zone').get_attribute('open') is None,'dangerous actions collapsed')
            page.locator('.admin-danger-zone summary').click()
            page.locator('[data-delete]').click();check(page.locator('.admin-confirm-player button[type=submit]').is_disabled(),'delete requires exact username')
            page.locator('.admin-confirm-player input').fill('alice');check(page.locator('.admin-confirm-player button[type=submit]').is_enabled(),'exact username enables confirmation')
            page.locator('.admin-confirm-player button[type=button]').click()
            page.locator('[data-gold] input').fill('100');page.locator('[data-gold] button').click()
            page.locator('.admin-player-editor').wait_for(state='hidden')
            check(any(path.endswith('/admin_adjust_player_gold') for _,path,_ in reqs),'gold adjusted from unified player editor in mock')
        elif name=='crops':
            check(page.locator('#admin-crops form').count()==25,'five types x five levels')
            page.locator('#admin-crop-search').fill('carrot')
            check(page.locator('.admin-crop-group:not([hidden])').count()==1,'crop search')
            page.locator('.admin-crop-group:not([hidden]) summary').click()
            row=page.locator('.admin-crop-group:not([hidden]) form').first
            save=row.locator('button[type=submit]')
            check(save.is_disabled(),'unchanged value cannot trigger writes')
            field=row.locator('input[type=number]').first;original=field.input_value()
            field.fill('999');check(save.is_enabled(),'dirty value enables save')
            row.get_by_text('คืนค่า',exact=True).click();check(field.input_value()==original and save.is_disabled(),'undo restores saved value')
            field.fill('888');save.click();page.wait_for_timeout(250)
            check(save.is_disabled() and row.get_by_text('บันทึกแล้ว',exact=True).count()==1,'save feedback and updated baseline')
            page.locator('#admin-crop-search').fill('')
            page.screenshot(path='/tmp/admin-crops-desktop.png')
        elif name in ['tools','animals','fishing','houses','characters']:
            counts={'tools':8,'animals':3,'fishing':5,'houses':9,'characters':6}
            check(page.locator('.admin-page:not([hidden]) form.admin-crop-row').count()==counts[name],name+' settings count and grouping')
            if name=='houses':
                for level in range(6,11):
                    row=page.locator('#admin-upgrades [data-sale="house:house-'+str(level)+'"]')
                    check(row.locator('input[type=number]').input_value()=='' and row.locator('input[type=checkbox]').is_disabled() and not row.locator('input[type=checkbox]').is_checked(),'new house Lv'+str(level)+' unpriced/closed')
                row=page.locator('#admin-upgrades [data-sale="house:house-6"]')
                price=row.locator('input[type=number]');sale=row.locator('input[type=checkbox]')
                price.fill('12345');row.locator('button[type=submit]').click();row.get_by_text('บันทึกแล้ว',exact=True).wait_for()
                check(not sale.is_checked() and sale.is_enabled(),'house price saved without opening sale')
                sale.check();row.locator('.admin-sale-controls').get_by_text('บันทึกแล้ว',exact=True).wait_for()
                sale.uncheck();row.locator('.admin-sale-controls').get_by_text('บันทึกแล้ว',exact=True).wait_for()
                check(any(m=='POST' and path.endswith('farm_upgrade_settings') and 'house-6' in (payload or '') for m,path,payload in reqs),'house price configured explicitly')
                toggles=[json.loads(payload) for m,path,payload in reqs if m=='POST' and path.endswith('item_sale_settings') and 'house:house-6' in (payload or '')]
                check([x['enabled'] for x in toggles]==[True,False],'house sale toggled independently')
            if name=='characters':
                assert page.locator('#admin-wardrobe [data-sale="character:owner-monk"]').count()==0
                premium=page.locator('#admin-wardrobe [data-sale="character:owner-catroyal"]')
                field=premium.locator('input[type=number]')
                assert field.input_value()=='' and not premium.locator('input[type=checkbox]').is_checked()
                field.fill('23456');premium.locator('button[type=submit]').click()
                premium.get_by_text('บันทึกแล้ว',exact=True).wait_for()
                premium.locator('input[type=checkbox]').check()
                page.wait_for_timeout(150)
                check(any(m=='POST' and path.endswith('farm_upgrade_settings') and 'owner-catroyal' in (payload or '') for m,path,payload in reqs),'new premium price saved only after admin intentionally configured it')
                check(any(m=='POST' and path.endswith('item_sale_settings') and 'owner-catroyal' in (payload or '') for m,path,payload in reqs),'new premium sale can be opened by admin')
            row=page.locator('.admin-page:not([hidden]) form.admin-crop-row').first
            if row.locator('input[type=checkbox]').count():
                row.locator('input[type=checkbox]').first.click();page.wait_for_timeout(180)
                check(any(m=='POST' and path.endswith('item_sale_settings') for m,path,data in reqs),'sale status mutation')
        elif name=='fashion':
            box=page.locator('#admin-fashion-gacha form');price=box.locator('input[type=number]');sale=box.locator('input[type=checkbox]')
            check(price.input_value()=='' and not sale.is_checked() and sale.is_disabled(),'fashion defaults unset and closed; no implicit pricing')
            price.fill('321');box.locator('button[type=submit]').click();box.get_by_text('บันทึกแล้ว',exact=True).wait_for()
            check(not sale.is_checked() and sale.is_enabled(),'price saved without opening sale')
            sale.check();box.locator('.admin-sale-controls').get_by_text('บันทึกแล้ว',exact=True).wait_for()
            sale.uncheck();box.locator('.admin-sale-controls').get_by_text('บันทึกแล้ว',exact=True).wait_for()
            check(any(m=='POST' and path.endswith('farm_upgrade_settings') and 'fashion-gacha' in (payload or '') for m,path,payload in reqs),'admin intentionally saved price')
            toggles=[json.loads(payload) for m,path,payload in reqs if m=='POST' and path.endswith('item_sale_settings') and 'gear:fashion-gacha' in (payload or '')]
            check([x['enabled'] for x in toggles]==[True,False],'separate sale on/off writes')
        check(page.locator('.admin-workspace').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2'),'desktop no horizontal overflow: '+name)
    page.set_viewport_size({'width':390,'height':844})
    for name in pages:
        page.locator('.admin-mobile-nav select').select_option(name)
        page.wait_for_timeout(100)
        check(page.locator('.admin-page:not([hidden])').get_attribute('data-page')==name,'mobile navigation: '+name)
        check(page.locator('.admin-workspace').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2'),'mobile no horizontal overflow: '+name)
        if name=='crops':
            page.locator('#admin-crops summary').first.click()
            page.screenshot(path='/tmp/admin-crops-mobile.png')
    page.locator('.admin-mobile-nav select').select_option('players')
    page.wait_for_timeout(400)
    page.screenshot(path='/tmp/admin-players-mobile.png')
    check(not errors,'no uncaught browser errors: '+str(errors))
    browser.close()
