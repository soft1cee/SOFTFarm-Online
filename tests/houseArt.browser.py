"""Cottage art: actual in-game house previews at all five levels, desktop and touch portrait.
Only run against a local mock.invalid-configured Vite build. No live player data.
"""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright,expect

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4207/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
prices={**{f'house-{n}':1000*n for n in range(6,11)},'house-2':1000,'house-3':5000,'house-4':15000,'house-5':50000,'character-owner-man':25000,'character-owner-woman':25000,'character-owner-monk':25000,'character-owner-woodland':30000,'wooden-rod':2000,'fishing-bait':15}
def check(condition,label):
    assert condition,label
    print('PASS:',label,flush=True)
async def run(browser,width,height,level,role="ordinary",open_sale=False):
    saved={'version':1,'gold':28000,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':level,'activeTool':'harvest','adminRevision':0,'plotRevision':2,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
    selected='gardener-man';unlocked=['owner-woman'];upgrades=[];characters=[];errors=[];requests=[];fail_upgrade=False;fail_character=True;lost_upgrade=False
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
    async def handler(route):
        nonlocal selected,unlocked,saved,fail_upgrade,fail_character,lost_upgrade
        req=route.request;method=req.method;parsed=urlparse(req.url);path=parsed.path;query=parse_qs(parsed.query)
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        requests.append((method,path))
        body=None;status=200
        if path=='/auth/v1/token':body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/rest/v1/profiles':body={'id':me,'is_admin':False,'username':'tester'}
        elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
        elif path=='/rest/v1/farm_removed_accounts':body=None
        elif path=='/rest/v1/coop_rooms':body=[] if query.get('owner_id',[''])[0].startswith('in.') else None
        elif path=='/rest/v1/farm_upgrade_settings':body=[{'key':k,'price':v} for k,v in prices.items()]
        elif path=='/rest/v1/item_sale_settings':body=[{'item_id':'character:owner-monk','enabled':False}]+[{'item_id':f'house:house-{n}','enabled':open_sale} for n in range(6,11)]
        elif path=='/rest/v1/farm_characters':body={'selected':selected,'unlocked':list(unlocked)}
        elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
        elif path=='/rest/v1/rpc/farm_purchase_house':
            args=json.loads(req.post_data);upgrades.append(args);assert args['p_level']==saved['houseLevel']+1 and args['p_revision']==saved.get('adminRevision',0),args
            await asyncio.sleep(.35)
            if fail_upgrade:
                fail_upgrade=False;status=400;body={'code':'P0001','message':'อัปเกรดไม่สำเร็จ (ทดสอบ)'}
            else:
                next_level=saved['houseLevel']+1;cost=prices['house-'+str(next_level)]
                assert saved['gold']>=cost
                assert args['p_unit_price']==cost; saved['houseLevel']=next_level;saved['gold']-=cost;saved['adminRevision']+=1;saved['saveSource']='house-upgrade';body=copy.deepcopy(saved)
                if lost_upgrade:
                    lost_upgrade=False;status=503;body={'code':'08006','message':'Reply lost after commit'}
        elif path=='/rest/v1/rpc/farm_choose_character':
            args=json.loads(req.post_data);id=args['outfit'];characters.append(id)
            await asyncio.sleep(.35)
            if id=='owner-man' and fail_character:
                fail_character=False;status=400;body={'code':'P0001','message':'ซื้อไม่สำเร็จ (ทดสอบ)'}
            else:
                if id.startswith('owner-') and id not in unlocked:
                    cost=prices['character-'+id];assert saved['gold']>=cost
                    saved['gold']-=cost;unlocked.append(id)
                selected=id;body={'selected':selected,'gold':saved['gold'],'unlocked':list(unlocked)}
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':min(36,18+6*(saved['houseLevel']-1)),'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/farm_is_staff':body=role=='staff'
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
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
    async def screenshot(name):
        if os.environ.get('HOUSE_TEST_SCREENSHOTS'):await page.screenshot(path=os.path.join(os.environ['HOUSE_TEST_SCREENSHOTS'],f'{name}-{width}.png'))
    async def ready(login=True):
        if login:
            await page.locator('#gate-username').fill('tester')
            await page.locator('#gate-password').fill('fakepass123')
            await page.locator('#login-submit').click()
        await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
        await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
        await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        await page.wait_for_timeout(1800) # eased camera at restored house location
    async def open_house():
        if await page.locator('#shop-panel').is_visible():await page.locator('#shop-close').click()
        click=page.touchscreen.tap if width<500 else page.mouse.click
        await click(width/2,height/2-104)
        await expect(page.locator('#shop-panel[data-mode=house]')).to_be_visible(timeout=10000)
        await expect(page.locator('.house-overview')).to_be_visible(timeout=10000)
    # Fix the game's artificial time to noon without freezing timers or input.
    seconds=int(time.time())
    noon=seconds-(seconds%1440)+720
    await page.clock.set_fixed_time(datetime.fromtimestamp(noon,tz=timezone.utc))
    await page.goto(url);await ready()
    out=Path(os.environ.get('HOUSE_ART_SCREENSHOTS','house-art-screenshots'));out.mkdir(parents=True,exist_ok=True)
    await page.screenshot(path=str(out/f'house-{level}-{width}-{role}-{open_sale}.png'))
    # Existing visible click/interaction rectangle remains at the same place.
    await open_house()
    await expect(page.locator('[data-house-current]')).to_have_text(str(level))
    art=page.locator('.house-overview .house-art')
    await expect(art).to_be_visible()
    check(await art.evaluate('(img)=>img.complete && img.naturalWidth>0'),'shared image thumbnail loads level '+str(level))
    await page.locator('#shop-panel').screenshot(path=str(out/f'menu-{level}-{width}-{role}-{open_sale}.png'))
    if level==5:
        if role=='staff' or open_sale:
            await expect(page.locator('#upgrade-house')).to_be_enabled()
            await page.locator('#upgrade-house').click();await expect(page.locator('.house-celebration')).to_be_visible(timeout=10000)
            assert saved['houseLevel']==6 and saved['gold']==22000 and len(upgrades)==1
            level=6;await page.locator('#house-celebration-close').click()
            check(True,'configured closed Admin/open ordinary purchase of Lv6 confirms once')
        else:
            await expect(page.locator('[data-house-tier="6"]')).to_have_count(0)
            await expect(page.locator('#upgrade-house')).to_have_count(0)
            check(True,'closed tier hidden from ordinary player')
    elif level>=6:
        await expect(page.locator('[data-house-current]')).to_have_text(str(level))
        check(True,'owned closed house level remains visible')
    await page.locator('#shop-close').click()
    # In portrait the wide houses may exceed viewport width at the default
    # zoom; capture a second view using the game's own zoom input.
    if True:
        await page.mouse.move(width/2,height/2);await page.mouse.wheel(0,350)
        await page.wait_for_timeout(350)
        await page.screenshot(path=str(out/f'house-{level}-{width}-{role}-{open_sale}-zoomed.png'))
    check(not errors,'no browser errors, level '+str(level)+' viewport '+str(width)+' '+str(errors))
    check(saved['houseLevel']==level and saved['gold']==(22000 if upgrades else 28000) and saved['plots']==[],'read-only mock inspection preserves progress')
    await page.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1440,900),(390,844)]:
            for level in [int(x) for x in os.environ.get("HOUSE_ART_LEVELS","1,2,3,4,5,6,7,8,9,10").split(",")]:
                await run(browser,width,height,level)
            await run(browser,width,height,5)
            await run(browser,width,height,5,'staff')
            await run(browser,width,height,5,'ordinary',True)
        await browser.close()

asyncio.run(main())
