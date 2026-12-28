"""Two actual game clients, mocked Supabase only. No production access."""
import asyncio,base64,copy,json,os,time,datetime
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect
from urllib.parse import urlparse,parse_qs
URL=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:47315/')
assert urlparse(URL).hostname in ('127.0.0.1','localhost')
HOST='11111111-1111-4111-8111-111111111111'
GUEST='22222222-2222-4222-8222-222222222222'
names={HOST:'host',GUEST:'guest'}
def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
def session(id):
 user={'id':id,'aud':'authenticated','role':'authenticated','email':names[id]+'@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
 jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':id,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
 return {'access_token':jwt,'refresh_token':'fake-refresh','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def farm(id,n,x):return {'version':1,'gold':999,'level':3,'exp':0,'seeds':n,'turnips':0,'seedInventory':{'turnip-lv1':n},'harvestInventory':{},'player':{'x':x,'y':304},'animals':[],'queue':[],'plots':[],'houseLevel':1,'activeTool':'hoe','adminRevision':0,'animalZoneUnlocked':False,'animalZonesUnlocked':{'chicken':False,'pig':False,'cow':False}}
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ['ADMIN_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
  states={HOST:farm(HOST,10,496),GUEST:farm(GUEST,2,560)}
  prefs={HOST:False,GUEST:False};offers={};sockets={};pages={};logs=[];errors=[];lost=True;direct_relation='accepted'
  def gift_result(o,me):
   return dict(o,state=copy.deepcopy(states[me]) if o['status']=='accepted' else None)
  def emit_presence():
   topic='realtime:coop-'+HOST
   members={id:{'metas':[{'phx_ref':id,'playerId':id}]} for id in names if (id,topic) in sockets}
   for id in names:
    if (id,topic) in sockets:
     sock,join=sockets[id,topic];sock.send(json.dumps([join,None,topic,'presence_state',members]))
  async def create(me,touch):
   nonlocal lost
   page=await browser.new_page(viewport={'width':390 if touch else 1280,'height':844 if touch else 800},has_touch=touch);pages[me]=page
   async def handler(route):
    nonlocal lost,direct_relation
    req=route.request;method=req.method;parsed=urlparse(req.url);path=parsed.path;q=parse_qs(parsed.query)
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
    if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
    data=json.loads(req.post_data) if req.post_data else {};body=None;status=200
    if path=='/auth/v1/token':body=session(me)
    elif path=='/auth/v1/user':body=session(me)['user']
    elif path=='/rest/v1/profiles':
     if 'username' in q:body=next(({'id':id,'username':n} for id,n in names.items() if q['username'][0]=='eq.'+n),None)
     elif q.get('id',[''])[0].startswith('in.'):body=[{'id':id,'username':n} for id,n in names.items() if id!=me]
     else:body={'id':me,'username':names[me],'is_admin':False}
    elif path=='/rest/v1/farms':
     id=q.get('owner_id',['eq.'+me])[0].removeprefix('eq.');body={'snapshot':copy.deepcopy(states.get(id,states[me]))}
    elif path=='/rest/v1/coop_rooms':
     if q.get('owner_id',[''])[0].startswith('in.'):body=[{'owner_id':HOST}]
     elif me==HOST:body={'owner_id':HOST}
    elif path=='/rest/v1/farm_removed_accounts':body=None
    elif path=='/rest/v1/friend_requests':
     if method=='POST':
      logs.append(('friend-post',me,data));status=201;direct_relation='pending';body=None
     elif q.get('or',[''])[0].startswith('(and('):
      body=[] if direct_relation is None else [{'sender_id':me,'recipient_id':GUEST if me==HOST else HOST,'status':direct_relation}]
     else:body=[] if 'pending' in q.get('status',[''])[0] else [{'sender_id':HOST,'recipient_id':GUEST,'status':'accepted'}]
    elif path=='/rest/v1/rpc/save_game_farm':
     incoming=data['state'];logs.append(('save',me,copy.deepcopy(incoming)))
     if incoming.get('adminRevision',0)!=states[me].get('adminRevision',0) or incoming.get('seedGiftRevision',0)!=states[me].get('seedGiftRevision',0):
      status=400;body={'message':'Seed gift update pending','code':'P0001'}
     else:states[me]=incoming
    elif path=='/rest/v1/rpc/farm_seed_gift_preference':
     if data.get('p_enabled') is not None:prefs[me]=data['p_enabled']
     body=prefs[me]
    elif path=='/rest/v1/rpc/farm_seed_gift_offer':
     logs.append(('offer',me,data));id=data['p_id'];rec=data['p_recipient']
     if not prefs[rec]:status=400;body={'message':'Player does not accept gifts','code':'P0001'}
     else:
      if id not in offers:offers[id]={'id':id,'sender':me,'recipient':rec,'senderName':names[me],'recipientName':names[rec],'room':HOST,'seed':data['p_seed'],'quantity':data['p_quantity'],'status':'pending','expiresAt':datetime.datetime.fromtimestamp(time.time()+20,datetime.timezone.utc).isoformat()}
      body=gift_result(offers[id],me)
    elif path=='/rest/v1/rpc/farm_seed_gift_status':
     o=offers.get(data['p_id']);body=gift_result(o,me) if o and me in (o['sender'],o['recipient']) else None
    elif path=='/rest/v1/rpc/farm_seed_gift_answer':
     o=offers[data['p_id']];logs.append(('answer',me,data))
     if o['status']=='pending':
      if data['p_accept']:
       for id,d in [(o['sender'],-1),(o['recipient'],1)]:
        states[id]['seedInventory'][o['seed']]+=d*o['quantity'];states[id]['seeds']=states[id]['seedInventory']['turnip-lv1'];states[id]['adminRevision']+=1;states[id]['seedGiftRevision']=states[id].get('seedGiftRevision',0)+1;states[id]['saveSource']='seed-gift'
       o['status']='accepted'
       if lost:lost=False;status=503;body={'message':'Response lost after commit','code':'08006'}
      else:o['status']='rejected'
     if status==200:body=gift_result(o,me)
    elif path=='/rest/v1/rpc/farm_seed_gift_cancel':
     o=offers[data['p_id']]
     if o['status']=='pending':o['status']='cancelled'
     body=gift_result(o,me)
    elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':18,'otherTilled':0,'otherPlanted':0}
    elif path=='/rest/v1/rpc/coop_growth_percent':body=20
    elif path=='/rest/v1/rpc/farm_is_staff':body=False
    elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
    elif path=='/rest/v1/farm_characters':body={'selected':'gardener-man','unlocked':['gardener-man']}
    elif path=='/rest/v1/rpc/coop_act':logs.append(('coop_act',me,data));body={'actor':states[me],'plots':[]}
    elif path.startswith('/rest/v1/rpc/'):body=None
    elif path.startswith('/rest/v1/'):body=[]
    await route.fulfill(status=status,headers=headers,body=json.dumps(body))
   await page.route('https://mock.invalid/**',handler)
   async def expose_scene(route):
    response=await route.fetch()
    await route.fulfill(response=response,body=(await response.text())+"\nwindow.testFarm=()=>game?.scene.getScene('farm');")
   await page.route('**/src/startGame.ts*',expose_scene)
   def ws(socket):
    def incoming(raw):
     if not isinstance(raw,str):
      # Realtime v2 sends user broadcasts as binary kind=3, with lengths for
      # join ref/ref/topic/event/metadata followed by JSON encoding marker.
      if raw[0]!=3:return
      jl,rl,tl,el,ml=raw[1:6];offset=7+jl+rl
      topic=raw[offset:offset+tl].decode();offset+=tl
      event=raw[offset:offset+el].decode();offset+=el+ml
      payload={'type':'broadcast','event':event,'payload':json.loads(raw[offset:].decode())}
      if event=='position':logs.append(('position',me,payload['payload']))
      for other in names:
       if other!=me and (other,topic) in sockets:
        peer,pjoin=sockets[other,topic];peer.send(json.dumps([pjoin,None,topic,'broadcast',payload]))
      return
     try:d=json.loads(raw)
     except:return
     if not isinstance(d,list):return
     join,ref,topic,event,payload=d
     if event=='phx_join':
      sockets[me,topic]=(socket,join);changes=payload.get('config',{}).get('postgres_changes',[])
      socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{'postgres_changes':[dict(x,id=i+1) for i,x in enumerate(changes)]}}]))
      if topic.startswith('realtime:coop-'):emit_presence()
     elif event in ('heartbeat','phx_leave','presence','broadcast'):
      socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
      if event=='presence' and topic.startswith('realtime:coop-'):emit_presence()
      if event=='broadcast':
       if payload.get('event')=='position':logs.append(('position',me,payload.get('payload')))
       for other in names:
        if other!=me and (other,topic) in sockets:
         peer,pjoin=sockets[other,topic];peer.send(json.dumps([pjoin,None,topic,'broadcast',payload]))
    socket.on_message(incoming)
   await page.route_web_socket('wss://mock.invalid/**',ws)
   page.on('pageerror',lambda e:errors.append(str(e)))
   await page.goto(URL);await page.locator('#gate-username').fill(names[me]);await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
   await page.locator('#start-screen').wait_for(state='hidden',timeout=30000);await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
   return page
  host=await create(HOST,False);guest=await create(GUEST,True)
  await aclick_farm_menu(guest,'account');await guest.locator('[data-tab=friends]').click()
  await guest.locator('[data-action=visit-friend]').click();await expect(guest.locator('#coop-location')).to_be_visible()
  emit_presence()
  await host.wait_for_timeout(500)
  emit_presence()
  await host.wait_for_timeout(2000)
  async def peer_point(page,other):
   await page.wait_for_function("(id)=>window.testFarm?.()?.peers.get(id)?.visible",arg=other,timeout=10000)
   return await page.evaluate("id=>{const s=window.testFarm(),c=s.cameras.main,b=s.peers.get(id).getBounds();return [(b.centerX-c.worldView.x)*c.zoom,(b.centerY-c.worldView.y)*c.zoom]}",other)
  async def right_peer():
   x,y=await peer_point(host,GUEST);await host.mouse.click(x,y,button='right')
  # Actual host sprite right click. Invalid ground retains native context menu.
  assert await host.evaluate("()=>document.querySelector('#game canvas').dispatchEvent(new MouseEvent('contextmenu',{clientX:100,clientY:350,bubbles:true,cancelable:true}))")
  await right_peer();popup=host.locator('#seed-gift-popup');await expect(popup).to_be_visible(timeout=10000)
  await popup.locator('#peer-add-friend').click();await expect(popup.locator('#peer-friend-status')).to_have_text('เป็นเพื่อนกันแล้ว');await expect(popup.locator('#peer-add-friend')).to_be_disabled();assert not any(a=='friend-post' for a,_,_ in logs)
  await popup.locator('input').fill('3');await popup.get_by_text('ยืนยันส่งคำขอ').click()
  await expect(popup).to_contain_text('ปิดรับของขวัญ');await popup.get_by_text('ปิด',exact=True).click()
  await aclick_farm_menu(guest,'account');await guest.locator('[data-tab=coop]').click()
  await guest.locator('#seed-gift-toggle').click();await expect(guest.locator('#seed-gift-toggle')).to_have_attribute('aria-checked','true')
  await guest.locator('#account-close').click()
  await right_peer();await expect(popup).to_be_visible();await popup.locator('input').fill('3');await popup.get_by_text('ยืนยันส่งคำขอ').click()
  await expect(popup).to_contain_text('กำลังรอ')
  incoming=guest.locator('#seed-gift-popup');await expect(incoming).to_contain_text('host ส่งเมล็ด')
  await host.mouse.click(528,432);await host.wait_for_timeout(200)
  assert not any(action=='coop_act' for action,_,_ in logs)
  await incoming.get_by_text('รับเมล็ด',exact=True).click()
  await expect(incoming).to_contain_text('เรียบร้อยแล้ว',timeout=15000)
  await expect(popup).to_contain_text('เรียบร้อยแล้ว',timeout=15000)
  await popup.get_by_text('ปิด',exact=True).click();await incoming.get_by_text('ปิด',exact=True).click()
  await expect(host.locator('#resource-counters')).to_contain_text('7');await expect(guest.locator('#resource-counters')).to_contain_text('5')
  assert states[HOST]['seedInventory']['turnip-lv1']==7 and states[GUEST]['seedInventory']['turnip-lv1']==5
  assert len([x for x in logs if x[0]=='answer'])==2 # lost reply replay
  # Mobile touch long-press actual peer sprite. Host enables receiving.
  await aclick_farm_menu(host,'account');await host.locator('[data-tab=coop]').click();await host.locator('#seed-gift-toggle').click();await expect(host.locator('#seed-gift-toggle')).to_have_attribute('aria-checked','true');await host.locator('#account-close').click()
  cdp=await guest.context.new_cdp_session(guest)
  x,y=await peer_point(guest,HOST)
  await cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]});await guest.wait_for_timeout(650);await cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  await expect(incoming).to_be_visible()
  direct_relation=None
  await incoming.locator('#peer-add-friend').tap()
  await expect(incoming.locator('#peer-friend-status')).to_have_text('ส่งคำขอเป็นเพื่อนแล้ว')
  await incoming.locator('#peer-add-friend').evaluate('(button)=>button.click()')
  assert [data for action,me,data in logs if action=='friend-post']==[{'sender_id':GUEST,'recipient_id':HOST}]
  print('PASS peer add: existing friendship checked, mobile explicit exact-ID new request, disabled duplicate, no extra sends',flush=True)
  await incoming.locator('input').fill('2');await incoming.get_by_text('ยืนยันส่งคำขอ').click()
  await expect(popup).to_contain_text('guest ส่งเมล็ด');await popup.get_by_text('ปฏิเสธ',exact=True).click()
  await expect(incoming).to_contain_text('ถูกปฏิเสธ')
  assert states[HOST]['seedInventory']['turnip-lv1']==7 and states[GUEST]['seedInventory']['turnip-lv1']==5
  assert not errors,errors
  print('PASS: real sprite context menu, mobile long press, receive off/enable, accept lost-reply retry exact, pending action blocked, reject, server/local seed balances preserved',flush=True)
  await browser.close()
asyncio.run(main())
