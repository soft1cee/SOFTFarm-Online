"""Account/password UI with actual browser, mock auth/DB and no real credentials."""
import asyncio,base64,copy,json,os,time
from pathlib import Path
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect
from urllib.parse import urlparse,parse_qs
url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4209/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1280,800),(390,844)]:
            errors=[];updates=[];saves=[]
            saved={'version':1,'gold':999,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':496,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'harvest','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
            page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
            async def handler(route):
                nonlocal saved
                req=route.request;method=req.method;path=urlparse(req.url).path
                headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
                if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
                body=None;status=200
                if path=='/auth/v1/token':body=session
                elif path=='/auth/v1/user' and method=='PUT':
                    payload=json.loads(req.post_data);updates.append(payload)
                    await asyncio.sleep(.2)
                    if payload.get('current_password')!='fakepass123':status=400;body={'msg':'Current password is incorrect','error_code':'invalid_credentials'}
                    else:body=user
                elif path=='/auth/v1/user':body=user
                elif path=='/rest/v1/profiles':body={'id':uid,'is_admin':False,'username':'tester','created_at':'2026-12-01T00:00:00Z'}
                elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
                elif path=='/rest/v1/farm_removed_accounts':body=None
                elif path=='/rest/v1/coop_rooms':body=None
                elif path=='/rest/v1/rpc/save_game_farm':
                    saved=json.loads(req.post_data)['state'];saves.append(copy.deepcopy(saved))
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
            await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
            await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
            await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
            await expect(page.locator('#header-level')).to_contain_text('999',timeout=15000)
            await aclick_farm_menu(page,'account')
            await expect(page.locator('#account-username')).to_have_text('tester')
            await expect(page.locator('#account-role')).to_have_text('ผู้เล่น')
            await expect(page.locator('#account-details')).to_contain_text(uid)
            await page.locator('#auth-save').click();await expect(page.locator('#friend-feedback strong')).to_have_text('บันทึกฟาร์มเรียบร้อย')
            assert len(saves)>0 and saved['gold']==999
            await page.locator('#auth-load').click();await expect(page.locator('#friend-feedback strong')).to_have_text('โหลดฟาร์มเรียบร้อย')
            assert saved['gold']==999
            if os.environ.get('ACCOUNT_SCREENSHOTS'):
                Path(os.environ['ACCOUNT_SCREENSHOTS']).mkdir(parents=True,exist_ok=True)
                await page.wait_for_timeout(300)
                await page.screenshot(path=str(Path(os.environ['ACCOUNT_SCREENSHOTS'])/f'account-{width}.png'))
            await page.locator('.account-tabs [data-tab="security"]').click()
            field=page.locator('#current-password');next=page.locator('#new-password');confirm=page.locator('#confirm-password');button=page.locator('#password-submit')
            await field.fill('wrongpass1');await next.fill('NewPassword123');await confirm.fill('NoMatch123')
            await expect(page.locator('#password-match')).to_contain_text('ยังไม่ตรงกัน')
            await page.locator('[data-show-password="current-password"]').click();await expect(field).to_have_attribute('type','text')
            await page.locator('[data-show-password="current-password"]').click();await expect(field).to_have_attribute('type','password')
            await button.click();await expect(page.locator('#password-result')).to_contain_text('ไม่ตรงกัน');assert not updates
            await confirm.fill('NewPassword123');await button.click();await expect(page.locator('#password-result')).to_contain_text('รหัสผ่านปัจจุบันไม่ถูกต้อง');assert len(updates)==1
            await field.fill('fakepass123');await button.click();await expect(page.locator('#password-result')).to_contain_text('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว')
            assert len(updates)==2 and updates[-1]['password']=='NewPassword123' and updates[-1]['current_password']=='fakepass123'
            for x in [field,next,confirm]:await expect(x).to_have_value('');await expect(x).to_have_attribute('type','password')
            if os.environ.get('ACCOUNT_SCREENSHOTS'):
                await page.screenshot(path=str(Path(os.environ['ACCOUNT_SCREENSHOTS'])/f'password-{width}.png'))
            await field.fill('fakepass123');await page.locator('[data-show-password="current-password"]').click()
            await page.locator('.account-tabs [data-tab="account"]').click();await page.locator('.account-tabs [data-tab="security"]').click()
            await expect(field).to_have_value('');await expect(field).to_have_attribute('type','password')
            assert not errors,errors
            print(f'PASS {width}x{height}: profile, save/load, mismatch/no API, show/hide, wrong-password rejection, confirmed change, reset on navigation, no errors',flush=True)
            await page.close()
        await browser.close()
asyncio.run(main())
