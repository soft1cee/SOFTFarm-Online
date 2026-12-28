"""House menu UI: actual in-game house clicks, server-confirmed upgrades and outfits.
Only run against a local mock.invalid-configured Vite build. No live player data.
"""
import asyncio,base64,copy,json,os,time
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright,expect

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4207/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
prices={'house-2':1000,'house-3':5000,'house-4':15000,'house-5':50000,'character-owner-man':25000,'character-owner-woman':25000,'character-owner-monk':25000,'character-owner-woodland':30000,'character-owner-moonfox':25000,'character-owner-mushroom':30000,'wooden-rod':2000,'fishing-bait':15}
def check(condition,label):
    assert condition,label
    print('PASS:',label,flush=True)
async def run(browser,width,height):
    saved={'version':1,'gold':28000,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'hoe','adminRevision':0,'plotRevision':2,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
    selected='owner-monk';unlocked=['owner-woman','owner-monk','owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal'];upgrades=[];characters=[];errors=[];requests=[];fail_upgrade=True;fail_character=True;lost_upgrade=False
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
        elif path=='/rest/v1/item_sale_settings':body=[{'item_id':'character:owner-moonfox','enabled':False},{'item_id':'character:owner-mushroom','enabled':True},{'item_id':'character:owner-starlight','enabled':True}]
        elif path=='/rest/v1/farm_characters':body={'selected':selected,'unlocked':list(unlocked)}
        elif path=='/rest/v1/rpc/save_game_farm':saved=json.loads(req.post_data)['state']
        elif path=='/rest/v1/rpc/farm_purchase_upgrade':
            args=json.loads(req.post_data);upgrades.append(args);assert args['kind']=='house',args
            await asyncio.sleep(.35)
            if fail_upgrade:
                fail_upgrade=False;status=400;body={'code':'P0001','message':'อัปเกรดไม่สำเร็จ (ทดสอบ)'}
            else:
                next_level=saved['houseLevel']+1;cost=prices['house-'+str(next_level)]
                assert saved['gold']>=cost
                saved['houseLevel']=next_level;saved['gold']-=cost;saved['saveSource']='upgrade';body=copy.deepcopy(saved)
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
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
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
    await page.goto(url);await ready()
    await open_house()
    panel=page.locator('#shop-panel')
    current=page.locator('[data-house-current]')
    upgrade=page.locator('#upgrade-house')
    result=page.locator('#house-result')
    popup=page.locator('.house-celebration')

    await page.locator('[data-house-tab=characters]').click()
    card=lambda id:page.locator('[data-character-id="'+id+'"]')
    button=lambda id:page.locator('[data-outfit="'+id+'"]')
    await expect(card('owner-monk')).to_contain_text('กำลังใช้')
    for legacy in ['owner-volt','owner-woodland']:await expect(card(legacy)).to_have_count(0)
    for basic in ['gardener-man','gardener-woman','owner-man','owner-woman']:await expect(card(basic)).to_be_visible()
    await screenshot('premium-wardrobe')
    async def instrument():
        await page.evaluate("""async()=>{const src=performance.getEntriesByType('resource').find(e=>e.name.includes('/phaser.js'));if(!src)throw Error('Phaser module not found');const Phaser=(await import(src.name)).default;const proto=Phaser.GameObjects.Sprite.prototype,original=proto.setFrame;window.premiumFrames=[];proto.setFrame=function(frame,...args){if(this.texture?.key?.startsWith('owner-')){window.premiumFrames.push([this.texture.key,Number(frame)]);if(window.premiumFrames.length>10000)window.premiumFrames.splice(0,1000);}return original.call(this,frame,...args)}}""")
    await instrument()
    for id in ['owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal']:
        await expect(button(id)).to_be_enabled()
        await button(id).click();await expect(card(id)).to_contain_text('กำลังใช้')
        assert selected==id and saved['gold']==28000
        await page.locator('#shop-close').click()
        # Phaser clears held menu keys on its next update after the dialog closes.
        await page.wait_for_timeout(180)
        await page.evaluate("window.premiumFrames=[]")
        for key in ['s','d','a','w']:
            await page.keyboard.down(key);await page.wait_for_timeout(360);await page.keyboard.up(key);await page.wait_for_timeout(120)
        frames=set(f[1] for f in await page.evaluate("window.premiumFrames") if f[0]==id)
        for row in range(4):
            assert row*4 in frames and row*4+1 in frames and row*4+2 in frames,(id,row,frames)
        await screenshot(id+'-walking')
        if id=='owner-moonfox':
            if width<500:
                point=await page.locator('[data-move=right]').bounding_box()
                await page.touchscreen.tap(point['x']+point['width']/2,point['y']+point['height']/2)
            await page.keyboard.press('1')
            await page.evaluate("window.premiumFrames=[]")
            hit=page.touchscreen.tap if width<500 else page.mouse.click
            await hit(width/2,432)
            await page.wait_for_timeout(380)
            frames=set(f[1] for f in await page.evaluate("window.premiumFrames") if f[0]==id)
            assert any(f%4==3 for f in frames),frames
        saved['player']={'x':816,'y':304}
        await page.reload();await ready(False);await open_house();await page.locator('[data-house-tab=characters]').click()
        await instrument()
    assert saved['gold']==28000 and 'owner-monk' in unlocked
    check(not errors,'premium roster, 4-direction animation, no browser errors '+str(errors))
    await page.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1440,900),(390,844)]:await run(browser,width,height)
        await browser.close()
asyncio.run(main())
