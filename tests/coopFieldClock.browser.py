import asyncio,base64,copy,json,os,time
from urllib.parse import urlparse
from playwright.async_api import async_playwright
me='11111111-1111-4111-8111-111111111111'
user={'id':me,'aud':'authenticated','role':'authenticated','email':'tester@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':me,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
session={'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def check(cond,msg):
 assert cond,msg
 print('PASS:',msg,flush=True)
async def run(browser,width,height):
 saved={'version':1,'gold':999,'level':4,'exp':21,'seeds':3,'turnips':0,'seedInventory':{'turnip-lv1':3},'harvestInventory':{'turnip':0},'player':{'x':336,'y':640},'animals':[],'queue':[],'plots':[],'houseLevel':10,'activeTool':'hoe','adminRevision':0,'plotRevision':0,'hoeId':'stone','hoeUses':10,'hoeInventory':['stone'],'hoeCharges':{'stone':10},'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
 calls=[];harvest_calls=[];errors=[];clock_bias=4500
 server_ms=lambda:int(time.time()*1000)-clock_bias
 page=await browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
 async def expose(route):
  response=await route.fetch();await route.fulfill(response=response,body=(await response.text())+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
 await page.route('**/src/startGame.ts*',expose)
 async def handler(route):
  req=route.request;path=urlparse(req.url).path;headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
  if req.method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
  body=None
  if path=='/auth/v1/token':body=session
  elif path=='/auth/v1/user':body=user
  elif path=='/rest/v1/profiles':body={'id':me,'is_admin':False,'username':'tester'}
  elif path=='/rest/v1/farms':body={'snapshot':copy.deepcopy(saved)}
  elif path=='/rest/v1/farm_removed_accounts':body=None
  elif path=='/rest/v1/coop_rooms':body={'owner_id':me}
  elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':[]}
  elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':36,'otherTilled':0,'otherPlanted':0,'serverNow':server_ms()}
  elif path=='/rest/v1/rpc/farm_is_staff':body=False
  elif path=='/rest/v1/rpc/coop_growth_percent':body=0
  elif path=='/rest/v1/rpc/farm_seed_gift_preference':body=False
  elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
  elif path=='/rest/v1/rpc/save_game_farm':
   incoming=json.loads(req.post_data)['state']
   assert incoming['adminRevision']==saved['adminRevision'],(incoming['adminRevision'],saved['adminRevision'])
   incoming['plots']=saved['plots'];incoming['plotRevision']=saved['plotRevision'];saved.update(incoming)
  elif path=='/rest/v1/rpc/coop_field_batch':
   a=json.loads(req.post_data);calls.append(a);await asyncio.sleep(.5)
   applied=[];skipped=[]
   for tile in a['p_tiles']:
    match=next((p for p in saved['plots'] if p['col']==tile['col'] and p['row']==tile['row']),None)
    if a['p_action']=='hoe' and not match and saved['hoeCharges']['stone']>0:
     saved['plots'].append({**tile,'tilled':True,'tilledBy':me,'plantedAt':None,'wateredAt':None,'cropId':None,'cropLevel':None});saved['hoeCharges']['stone']-=1;saved['hoeUses']-=1;applied.append(tile)
    elif a['p_action']=='seed' and match and match['plantedAt'] is None and saved['seedInventory']['turnip-lv1']>0:
     match.update({'plantedAt':server_ms(),'wateredAt':None,'cropId':'turnip','cropLevel':1,'plantedBy':me});saved['seedInventory']['turnip-lv1']-=1;saved['seeds']-=1;applied.append(tile)
    else:skipped.append({**tile,'reason':'no_seeds'})
   if applied:saved['adminRevision']+=1;saved['plotRevision']+=1;saved['saveSource']='coop'
   body={'actor':copy.deepcopy(saved),'plots':copy.deepcopy(saved['plots']),'plotRevision':saved['plotRevision'],'serverNow':server_ms(),'quota':{'limit':36,'otherTilled':0,'otherPlanted':0},'applied':applied,'skipped':skipped}
  elif path=='/rest/v1/rpc/coop_harvest_batch':
   a=json.loads(req.post_data);harvest_calls.append(a);await asyncio.sleep(.2)
   harvested=[]
   for tile in a['p_tiles']:
    match=next((p for p in saved['plots'] if p['col']==tile['col'] and p['row']==tile['row']),None)
    assert match and server_ms()>=match['readyAt'],('early harvest',server_ms(),match['readyAt'])
    saved['plots'].remove(match);saved['harvestInventory']['turnip']+=2;saved['turnips']+=2;harvested.append({**tile,'quantity':2,'credited':True})
   if harvested:saved['adminRevision']+=1;saved['harvestRevision']=saved['adminRevision'];saved['plotRevision']+=1;saved['saveSource']='coop-harvest'
   body={'actor':copy.deepcopy(saved),'plots':copy.deepcopy(saved['plots']),'plotRevision':saved['plotRevision'],'serverNow':server_ms(),'harvested':harvested,'skipped':[]}
  elif path=='/rest/v1/rpc/coop_act':raise AssertionError('Unexpected per-plot RPC')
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
    changes=payload.get('config',{}).get('postgres_changes',[]);socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
    if topic.startswith('realtime:coop-'):socket.send(json.dumps([join,None,topic,'presence_state',{}]))
   elif event in ('heartbeat','phx_leave','presence','broadcast'):socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
  socket.on_message(incoming)
 await page.route_web_socket('wss://mock.invalid/**',ws)
 page.on('pageerror',lambda e:errors.append(str(e)))
 await page.goto('http://127.0.0.1:4188/')
 await page.locator('#gate-username').fill('tester');await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
 await page.locator('body.game-ready').wait_for(state='attached',timeout=30000);await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
 await page.wait_for_function("window.testFarm && window.testFarm()?.coopOwner && window.testFarm().quotaReady",timeout=20000)
 await page.evaluate("async()=>{const s=window.testFarm(),{plotPoint}=await import('/src/world/gardenLayout.ts'),a=plotPoint(4,10),b=plotPoint(7,10),c=s.cameras.main;c.stopFollow();c.setZoom(1.1);c.centerOn((a.x+b.x)/2,a.y);s.farm.activeTool='hoe';s.farm.selectedSeedId='turnip-lv1';s.refreshHud()}");await page.wait_for_timeout(500)
 async def screen(col,row=10):
  return await page.evaluate("async([col,row])=>{const s=window.testFarm(),c=s.cameras.main,{plotPoint}=await import('/src/world/gardenLayout.ts'),p=plotPoint(col,row);return [(p.x-c.worldView.x)*c.zoom,(p.y-c.worldView.y)*c.zoom]}",[col,row])
 async def click(col,row=10):
  x,y=await screen(col,row)
  if width<500:
   assert await page.evaluate('([x,y])=>document.elementFromPoint(x,y)?.tagName==="CANVAS"',[x,y])
   await page.touchscreen.tap(x,y)
  else:await page.mouse.click(x,y)
 await click(4);await click(5);await click(6);await click(7)
 # Pending field preview renders before a commit; duplicate does not spend charges.
 check(await page.evaluate("window.testFarm().pendingFields.size>0 && window.testFarm().plotViews.size>0"),'visible immediate field preview')
 await page.wait_for_function("!window.testFarm().drainingCrops",timeout=10000)
 check(len(saved['plots'])==4 and saved['hoeCharges']['stone']==6 and len(calls)<4,'four tills; fewer RPCs than tiles, exact charges')
 before=len(calls)
 await page.evaluate("()=>{const s=window.testFarm();s.farm.activeTool='seed';s.refreshHud()}")
 for col in [4,5,6,7]:await click(col)
 await page.wait_for_function("!window.testFarm().drainingCrops",timeout=10000)
 check(sum(p['plantedAt'] is not None for p in saved['plots'])==3 and saved['seeds']==0,'three seeds maximum, no negative balance')
 check(len(calls)-before<=3,'seed inputs are batched')
 # Inject a crop that the device says is already ripe, but server still has 2 seconds.
 # Use the exact shared clock formula to pick the wateredAt boundary.
 ready_at=server_ms()+2100
 def growth(t):return t+((t//3600000)*600000+min(600000,max(0,t%3600000-900000)))/2
 duration=await page.evaluate("window.testFarm().farm.seedVariant('turnip',1).growthMs")
 watered=ready_at-duration
 while growth(ready_at)-growth(watered)<duration:watered-=1
 while growth(ready_at)-growth(watered+1)>=duration: watered+=1
 crop=saved['plots'][0];crop.update({'wateredAt':watered,'plantedAt':watered,'readyAt':ready_at})
 saved['plotRevision']+=1
 await page.evaluate("([plots,rev])=>{const s=window.testFarm();s.applySharedPlots(plots,rev);s.farm.activeTool='harvest';s.refreshHud()}",[copy.deepcopy(saved['plots']),saved['plotRevision']])
 await page.wait_for_timeout(200)
 check(not await page.evaluate("window.testFarm().harvestReadyMarkers.has('4,10')"),'clock-fast device does not show ready sparkle before server')
 await click(4)
 check(not harvest_calls,'early tap does not send a harvest request')
 await page.wait_for_function("window.testFarm().harvestReadyMarkers.has('4,10')",timeout=10000)
 await click(4)
 await page.wait_for_function("!window.testFarm().farm.get(4,10)",timeout=10000)
 check(len(harvest_calls)==1 and saved['harvestInventory']['turnip']==2,'first ready click succeeds, no bounce and exactly one award')
 check(not errors,'no browser errors '+str(errors))
 await page.close()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True,args=['--enable-unsafe-swiftshader'])
  for w,h in [(1280,800),(390,844)]:await run(browser,w,h)
  await browser.close()
asyncio.run(main())
