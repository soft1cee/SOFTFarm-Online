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
    saved={'version':1,'gold':28000,'level':3,'exp':25,'seeds':4,'turnips':0,'seedInventory':{'turnip-lv1':4},'harvestInventory':{},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'harvest','adminRevision':0,'plotRevision':2,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
    selected='gardener-man';unlocked=['owner-woman'];upgrades=[];characters=[];errors=[];requests=[];fail_upgrade=True;fail_character=True;lost_upgrade=False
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
    await expect(current).to_have_text('1')
    await expect(page.locator('.house-wallet')).to_contain_text('28,000')
    for tier,cap in enumerate([18,24,30,36,36],1):
        await expect(page.locator(f'[data-house-tier="{tier}"]')).to_contain_text(f'{cap} ช่อง')
    await expect(page.locator('.house-next')).to_contain_text('คอกไก่')
    await expect(page.locator('.house-next')).to_contain_text('คอกหมู')
    await expect(page.locator('.house-next')).to_contain_text('ตกปลา')
    await expect(page.locator('.house-next')).to_contain_text('ซื้อคอกที่ร้านค้าแยกต่างหาก')
    await expect(page.locator('.house-next')).to_contain_text('5,000 เหรียญ')
    await expect(page.locator('.house-next')).to_contain_text('20,000 เหรียญ')
    await expect(page.locator('.house-next')).to_contain_text('1,000 เหรียญ')
    check(await page.locator('#shop-content').evaluate('el=>el.scrollWidth<=el.clientWidth+2'),'house content fits viewport without horizontal scroll')
    await screenshot('house-upgrade')
    before_prices=len([r for r in requests if r[1]=='/rest/v1/farm_upgrade_settings'])
    await upgrade.click();await expect(upgrade).to_be_disabled()
    await upgrade.evaluate('(el)=>el.click()')
    await expect(result).to_contain_text('อัปเกรดไม่สำเร็จ')
    await expect(current).to_have_text('1')
    check(await popup.count()==0 and saved['houseLevel']==1 and saved['gold']==28000 and len(upgrades)==1,'failed upgrade keeps level, gold and no success popup; double click sends only one RPC')
    await expect(upgrade).to_be_enabled();await upgrade.click()
    await expect(popup).to_be_visible(timeout=10000)
    await expect(popup).to_contain_text('บ้านระดับ 2')
    for benefit in ['24 ช่อง','คอกไก่','คอกหมู','ตกปลา','ซื้อคอกที่ร้านค้าแยกต่างหาก']:
        await expect(popup).to_contain_text(benefit)
    check(saved['houseLevel']==2 and saved['gold']==27000 and len(upgrades)==2,'confirmed server upgrade charges once and celebrates actual unlocked benefits')
    await screenshot('house-celebration')
    await page.locator('#house-celebration-close').click()
    await expect(popup).to_have_count(0)
    await expect(current).to_have_text('2')
    await expect(page.locator('.house-next')).to_contain_text('30')
    await expect(page.locator('.house-next')).to_contain_text('คอกวัว')
    await expect(page.locator('.house-next')).to_contain_text('50,000')
    await expect(page.locator('.house-next')).to_contain_text('ที่ขโมยพืช')
    check(not saved['animalZoneUnlocked'] and not any(saved['animalZonesUnlocked'].values()),'new purchase eligibility does not silently grant animal pens')
    await page.locator('[data-house-tab=characters]').click()
    card=lambda id:page.locator('[data-character-id="'+id+'"]')
    button=lambda id:page.locator('[data-outfit="'+id+'"]')
    await expect(card('gardener-man')).to_contain_text('กำลังใช้')
    await expect(button('gardener-man')).to_be_disabled()
    await expect(card('gardener-woman')).to_contain_text('ฟรี')
    await expect(card('owner-woman')).to_contain_text('เป็นเจ้าของแล้ว')
    await expect(card('owner-man')).to_contain_text('25,000')
    await expect(button('owner-man')).to_be_enabled()
    for retired in ['owner-monk','owner-volt','owner-woodland']:
        await expect(card(retired)).to_have_count(0)
    await expect(card('owner-moonfox')).to_contain_text('ปิดขาย')
    await expect(button('owner-moonfox')).to_be_disabled()
    await expect(card('owner-starlight')).to_contain_text('ไม่ทราบราคา')
    await expect(button('owner-starlight')).to_be_disabled()
    await expect(button('owner-mushroom')).to_be_disabled()
    await expect(button('owner-catroyal')).to_be_disabled()
    await screenshot('house-wardrobe')
    await button('gardener-woman').click()
    await expect(card('gardener-woman')).to_contain_text('กำลังใช้')
    check(selected=='gardener-woman' and saved['gold']==27000,'free character selection charges nothing')
    await button('owner-man').click();await expect(button('owner-man')).to_be_disabled()
    await button('owner-man').evaluate('(el)=>el.click()')
    await expect(result).to_contain_text('ซื้อไม่สำเร็จ')
    check(selected=='gardener-woman' and 'owner-man' not in unlocked and saved['gold']==27000,'failed character purchase does not falsely unlock or charge')
    await expect(button('owner-man')).to_be_enabled();await button('owner-man').click()
    await expect(card('owner-man')).to_contain_text('กำลังใช้')
    check(selected=='owner-man' and unlocked.count('owner-man')==1 and saved['gold']==2000,'locked character bought and equipped exactly once')
    await button('gardener-man').click()
    await expect(card('owner-man')).to_contain_text('เป็นเจ้าของแล้ว')
    await button('owner-man').click()
    await expect(card('owner-man')).to_contain_text('กำลังใช้')
    check(saved['gold']==2000 and characters==['gardener-woman','owner-man','owner-man','gardener-man','owner-man'],'owned character equip has no second charge and repeated click did not submit')
    await page.locator('[data-house-tab=upgrade]').click()
    await expect(upgrade).to_be_disabled()
    await expect(page.locator('.house-cost')).to_contain_text('ขาดอีก 3,000 เหรียญ')
    check(len([r for r in requests if r[1]=='/rest/v1/farm_upgrade_settings'])==before_prices,'tabs and successful purchases do not repeat the price catalog request')
    await page.locator('#shop-close').click()
    await open_house()
    await expect(current).to_have_text('2')
    check(await popup.count()==0,'reopening does not repeat celebration')
    if width>500:
        # Simulate a committed upgrade whose HTTP reply was lost. Never allow a
        # second charge using stale level/wallet or display fake confirmation.
        await page.locator('#shop-close').click();saved['gold']=10000;lost_upgrade=True
        await page.reload();await ready(False);await open_house()
        await expect(current).to_have_text('2');await upgrade.click()
        await expect(page.locator('#farm-load-status')).to_be_visible(timeout=10000)
        await expect(page.locator('#farm-load-message')).to_contain_text('ยังยืนยันผลอัปเกรดไม่ได้')
        check(saved['houseLevel']==3 and saved['gold']==5000 and len(upgrades)==3 and await popup.count()==0,'lost reply blocks stale retries, no fake popup or duplicate charge')
        await page.reload();await ready(False);await open_house()
        await expect(current).to_have_text('3');await expect(page.locator('.house-wallet')).to_contain_text('5,000')
        check(await popup.count()==0,'fresh server load reconciles committed level and wallet without duplicate popup')
    # Simulate another authenticated saved state solely in mock; new tiers are closed.
    await page.locator('#shop-close').click();saved['houseLevel']=5
    await page.reload();await ready(False);await open_house()
    await expect(current).to_have_text('5')
    await expect(page.locator('.house-next')).to_contain_text('ยังไม่เปิดให้อัปเกรด')
    await expect(page.locator('.house-overview')).to_contain_text('36 ช่อง')
    check(await upgrade.count()==0 and await popup.count()==0,'closed new tier hides upgrade and has no false celebration')
    check(await page.locator('[data-house-tier="6"]').count()==0,'closed future tier is absent from roadmap')
    await page.locator('#shop-close').click();saved['houseLevel']=10
    await page.reload();await ready(False);await open_house()
    await expect(current).to_have_text('10')
    await expect(page.locator('.house-next')).to_contain_text('บ้านระดับสูงสุด')
    check(await page.locator('.house-overview .house-art').evaluate('(img)=>img.complete&&img.naturalWidth>0'),'owned level 10 renders even though new tiers closed')

    check(saved['seedInventory']['turnip-lv1']==4 and not saved['plots'] and not saved['animals'],'original resources and saved world unchanged')
    check(not errors,'no browser errors '+str(errors))
    print(f'PASS {width}x{height}: house UI, exact tier benefits, server-confirmed popup and wardrobe',flush=True)
    await page.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in [(1440,900),(390,844)]:await run(browser,width,height)
        await browser.close()
asyncio.run(main())
