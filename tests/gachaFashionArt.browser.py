"""All fifty original fashion visuals in running game, mock network only; fake local accounts, no live DB."""
import asyncio,base64,copy,json,os,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright

url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4343/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def check(condition,msg):
    assert condition,msg
    print('PASS:',msg,flush=True)
now=(int(time.time())//1440*1440+720)*1000
import re
ids=re.findall(r"'(farm-fashion-[a-z-]+)': \{name:",(Path(__file__).parent.parent/'src/simulation/fashionEffects.ts').read_text(encoding='utf-8'))
assert len(ids)==50
async def run(browser,width,height):
    saved={'version':1,'gold':1000,'level':4,'exp':21,'seeds':6,'turnips':4,'seedInventory':{'turnip-lv1':6},'harvestInventory':{i:1 for i in ids},'player':{'x':816,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':3,'activeTool':'harvest','adminRevision':0,'seedGiftRevision':0,'plotRevision':10,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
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

    await page.clock.set_fixed_time(datetime.fromtimestamp(now/1000,tz=timezone.utc))
    await page.goto(url)
    await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
    await page.locator('body.game-ready').wait_for(state='attached',timeout=30000)
    await page.locator('#start-screen').wait_for(state='hidden',timeout=30000)
    await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
    await page.wait_for_timeout(1800)
    # Metadata and inventory previews use the same immutable procedural art
    # as the runtime. Test every effect using a fake owned snapshot only.
    inventory=await page.evaluate("async()=>{const m=await import('/src/simulation/fashionEffects.ts'),p=await import('/src/ui/grantFashionPreview.ts');return m.GACHA_FASHION_IDS.map(id=>({id,rarity:m.FASHION_EFFECTS[id].rarity,category:m.FASHION_EFFECTS[id].category,preview:p.grantFashionPreview(id,'fallback')}))}")
    check(len(inventory)==50 and len({i['preview'] for i in inventory})==50,'fifty unique original SVG inventories')
    check({r:sum(i['rarity']==r for i in inventory) for r in ['common','rare','epic','legendary']}=={'common':25,'rare':12,'epic':8,'legendary':5},'exact 25/12/8/5 rarity distribution')
    check({c:sum(i['category']==c for i in inventory) for c in ['head','back','other']}=={'head':18,'back':16,'other':16},'exact 18/16/16 category distribution')
    out=Path(os.environ.get('FASHION_ART_SCREENSHOTS','fashion-art-screenshots'));out.mkdir(parents=True,exist_ok=True)
    before=len(mutations)
    for item in inventory:
        id=item['id'];slot=item['category']
        await page.evaluate("([id,slot])=>{window.testFarm().equippedFashion={head:null,back:null,other:null,[slot]:id}}",[id,slot])
        await page.wait_for_timeout(220)
        data=await page.evaluate("slot=>{const s=window.testFarm(),p=s.player,c=s.cameras.main,r=s.selfFashionLayers[slot],a=r.layers[0];return {id:r.id,layers:r.layers.length,visible:a.visible,commands:a.commandBuffer.length,x:(p.x-c.worldView.x)*c.zoom,y:(p.y-c.worldView.y)*c.zoom}}",slot)
        check(data['id']==id and data['layers']==3 and data['visible'] and data['commands']>10,id+' renders actual equipped character layer')
        x=max(0,min(width-150,data['x']-75));y=max(0,min(height-155,data['y']-135))
        await page.screenshot(clip={'x':x,'y':y,'width':150,'height':155},path=str(out/f'{id}-{width}.png'))
    await page.evaluate("()=>{window.testFarm().equippedFashion={head:null,back:null,other:null}}")
    await page.wait_for_timeout(150)
    check(await page.evaluate("Object.keys(window.testFarm().selfFashionLayers).length===0"),'unequip clears visual effect')
    check(len(mutations)==before,'render-only fashion changes add no game/network writes')
    check(not errors,'all fifty effects no browser errors '+str(errors))
    # Compare all four redesigned back items at actual standing scale, all
    # four facing directions, with simultaneous head and separate other effect.
    for back in ['woven-basket','blue-scarf','sprout-pack','ladybug-shell']:
      for direction in ['south','north','east','west']:
        await page.evaluate("([back,direction])=>{const s=window.testFarm();s.equippedFashion={head:'farm-fashion-straw-hat',back:'farm-fashion-'+back,other:'farm-fashion-rain-cloud'};s.direction=direction}",[back,direction])
        await page.wait_for_timeout(150)
        data=await page.evaluate("(()=>{const s=window.testFarm(),p=s.player,c=s.cameras.main;return {count:Object.keys(s.selfFashionLayers).length,x:(p.x-c.worldView.x)*c.zoom,y:(p.y-c.worldView.y)*c.zoom}})()")
        check(data['count']==3,'simultaneous head/back/other '+back+' '+direction)
        x=max(0,min(width-170,data['x']-85));y=max(0,min(height-165,data['y']-145))
        await page.screenshot(clip={'x':x,'y':y,'width':170,'height':165},path=str(out/f'triple-{back}-{direction}-{width}.png'))
    if width>500:
        await page.evaluate("items=>{const panel=document.createElement('div');panel.id='art-preview-qa';Object.assign(panel.style,{position:'fixed',inset:'0',zIndex:'999999',background:'#263b30',display:'grid',gridTemplateColumns:'repeat(10,1fr)',gridTemplateRows:'repeat(5,1fr)',gap:'7px',padding:'12px'});for(const i of items){const d=document.createElement('div');Object.assign(d.style,{display:'grid',placeItems:'center',background:'#31493a',borderRadius:'8px',color:'white',font:'12px sans-serif'});d.innerHTML=i.preview+'<span>'+i.id.replace('farm-fashion-','')+'</span>';d.querySelector('svg').style.width='90px';d.querySelector('svg').style.height='90px';panel.append(d)}document.body.append(panel)}",inventory)
        await page.screenshot(path=str(out/'inventory-previews.png'))
    await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        for width,height in ({'desktop':[(1440,900)],'mobile':[(390,844)]}.get(os.environ.get('FASHION_TEST_CASE'),[(1440,900),(390,844)])):await run(browser,width,height)
        await browser.close()
asyncio.run(main())
