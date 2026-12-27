"""Real game animal sprite visual and interaction regression; fake local accounts, no live DB."""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4334/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
now= (int(time.time())//3600*3600+1800)*1000
kinds={'chicken':(47,4,'egg'),'pig':(57,17,'bacon'),'cow':(46,30,'milk')}
async def run(browser,width,height,kind):
    left,top,product=kinds[kind]
    saved={'version':1,'gold':1000,'level':4,'exp':21,'seeds':6,'turnips':4,'seedInventory':{'turnip-lv1':6},'harvestInventory':{kind+'-feed':5,product:0},'player':{'x':(left+7)*32+16,'y':(top+5)*32+18},'animals':[{'id':i+1234,'kind':kind,'fedAt':fed,'happy':True} for i,fed in enumerate([None,now-1000,now-120000])],'queue':[],'plots':[],'houseLevel':3,'activeTool':'feed','selectedFeedKind':kind,'adminRevision':0,'seedGiftRevision':0,'plotRevision':10,'animalZoneUnlocked':True,'animalZonesUnlocked':{'chicken':True,'pig':True,'cow':True}}
    original=copy.deepcopy(saved);requests=[];errors=[];mutations=[]
    page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
    async def expose(route):
        response=await route.fetch()
        await route.fulfill(response=response,body=(await response.text())+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
    await page.route('**/src/startGame.ts*',expose)
    async def handler(route):
        req=route.request;method=req.method;parsed=urlparse(req.url);path=parsed.path
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        requests.append((method,path))
        body=None
        if path=='/auth/v1/token':body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/rest/v1/profiles':body={'id':me,'is_admin':False,'username':'tester'}
        elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
        elif path in ('/rest/v1/farm_removed_accounts','/rest/v1/coop_rooms'):body=None
        elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':[]}
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':30,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/farm_is_staff':body=False
        elif path=='/rest/v1/rpc/farm_seed_gift_preference':body=False
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path=='/rest/v1/rpc/save_game_farm':
            mutations.append(path); saved.update(json.loads(req.post_data)['state'])
        elif path in ['/rest/v1/rpc/coop_act','/rest/v1/rpc/coop_harvest_batch','/rest/v1/rpc/coop_water_batch']:mutations.append(path)
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        await route.fulfill(status=200,headers=headers,body=json.dumps(body))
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

    await page.add_init_script(f'const native=Date.now.bind(Date);const offset={now}-native();Date.now=()=>native()+offset;')
    await page.goto(url)
    await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
    await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
    await page.wait_for_timeout(1800)
    check(await page.evaluate("window.testFarm().animalViews.size")==3,f'{kind}: preserved all animal-ID views')
    before=len(mutations)
    async def walking():
        return await page.evaluate("(()=>{const v=window.testFarm().animalViews.get(1235);return [v.x,v.y,v.getAt(0).texture.key]})()")
    tracked=[await walking()]
    for _ in range(5):
        await page.wait_for_timeout(200)
        tracked.append(await walking())
    check(len({p[2] for p in tracked})>=2 and len({(p[0],p[1]) for p in tracked})>=2,f'{kind}: actual walking position and stride poses advance')
    check(len(mutations)==before,f'{kind}: animation adds no saves')
    check(await page.evaluate("(kind)=>Array.from(window.testFarm().animalViews.values()).every(v=>v.getAt(0).texture.key.startsWith('animal-art:'+kind+':')&&!v.getAt(0).input)",kind),f'{kind}: original cached texture, no new hitbox')
    # Zoom naturally for the small portrait viewport to keep the pen visible.
    if width<500:
        await page.mouse.move(width/2,height/2);await page.mouse.wheel(0,-300)
        await page.wait_for_timeout(1100)
    out=Path(os.environ.get('ANIMAL_ART_SCREENSHOTS','animal-art-screenshots'));out.mkdir(parents=True,exist_ok=True)
    await page.screenshot(path=str(out/f'{kind}-{width}.png'))
    async def click(id):
        x,y=await page.evaluate("id=>{const s=window.testFarm(),c=s.cameras.main,v=s.animalViews.get(id);return [(v.x-c.worldView.x)*c.zoom,(v.y-c.worldView.y)*c.zoom]}",id)
        if width<500:await page.touchscreen.tap(x,y)
        else:await page.mouse.click(x,y)
    await page.locator('[data-tool=feed]').click()
    await click(1234)
    await page.wait_for_timeout(1400)
    check(saved['animals'][0]['fedAt'] is not None and saved['harvestInventory'][kind+'-feed']==4,f'{kind}: actual hungry feed consumes exactly one bag')
    await page.locator('[data-tool=harvest]').click()
    await click(1236)
    await page.wait_for_timeout(1400)
    check(saved['animals'][2]['fedAt'] is None and saved['harvestInventory'][product]==1,f'{kind}: actual ready collection grants original product exactly once')
    check([a['id'] for a in saved['animals']]==[a['id'] for a in original['animals']] and saved['gold']==original['gold'],f'{kind}: animal identities, count and gold preserved')
    check(not errors,'no browser errors '+str(errors))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in ({'mobile':[(390,844)],'desktop':[(1440,900)]}.get(os.environ.get('ANIMAL_ART_CASE'),[(1440,900),(390,844)])):
            for kind in kinds:await run(browser,width,height,kind)
        await browser.close()
asyncio.run(main())
