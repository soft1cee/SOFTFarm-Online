"""Two actual mock Chrome clients: staff warp appearance (not regular Co-op).
Only localhost and mock.invalid; no live identities or data mutations.
"""
import asyncio,base64,copy,json,os,time
from urllib.parse import urlparse,parse_qs
from farm_menu_test import click_farm_menu, aclick_farm_menu
from playwright.async_api import async_playwright,expect
url=os.environ.get('ADMIN_TEST_URL','http://127.0.0.1:4214/')
assert urlparse(url).hostname in ('127.0.0.1','localhost')
admin='11111111-1111-4111-8111-111111111111'; player='22222222-2222-4222-8222-222222222222'; host='33333333-3333-4333-8333-333333333333'
names={admin:'admin_tester',player:'farmer',host:'host_friend'}
skins=['owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal']
effects=['firefly-aura','sakura-wings','star-halo','wing02','wing01']
def b64(o):return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
def identity(uid):
    user={'id':uid,'aud':'authenticated','role':'authenticated','email':names[uid]+'@example.invalid','app_metadata':{},'user_metadata':{},'created_at':'2026-12-01T00:00:00Z'}
    jwt=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':uid,'role':'authenticated','aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time())})+'.fake'
    return user,{'access_token':jwt,'refresh_token':'fake-'+uid,'expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user}
def base(uid):
    return {'version':1,'gold':100000 if uid==admin else 999,'level':3,'exp':25,'seeds':4,'turnips':3,'seedInventory':{'turnip-lv1':4},'harvestInventory':{'turnip':3,**{key:1 for key in effects},'santa-hat':1},'player':{'x':816 if uid==admin else 900,'y':304 if uid==admin else 320},'animals':[],'queue':[],'plots':[],'houseLevel':2,'adminRevision':0,'plotRevision':1}
def check(c,msg):assert c,msg;print('PASS:',msg,flush=True)
async def run(browser,guest):
    state={uid:base(uid) for uid in [admin,player,host]};selected={admin:'gardener-man',player:'owner-catroyal',host:'gardener-man'}
    unlocked={admin:list(skins[1:]),player:['owner-catroyal'],host:[]}
    state[player]['wingEquipped']=True;state[player]['santaHatEquipped']=True # deliberately old saved wing flag
    region=host if guest else player;active_region=player;lease=None;positions={player:(900,320)};writes=[];calls=[];errors=[]
    pages={uid:await browser.new_page(viewport={'width':1280,'height':800}) for uid in [admin,player]}
    def appearance(uid):
        s=state[uid];wing=s.get('equippedWing') or ('wing01' if s.get('wingEquipped') else None)
        if not s['harvestInventory'].get(wing,0):wing=None
        return {'outfit':selected[uid],'wing':wing,'hat':bool(s.get('santaHatEquipped') and s['harvestInventory'].get('santa-hat',0))}
    async def handler(route,uid):
        nonlocal lease,active_region
        user,session=identity(uid)
        req=route.request;method=req.method;parts=urlparse(req.url);path=parts.path;query=parse_qs(parts.query)
        args=json.loads(req.post_data or '{}') if req.post_data else {};calls.append((uid,path,copy.deepcopy(args)))
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'}
        if method=='OPTIONS':return await route.fulfill(status=204,headers=headers)
        body=None;status=200
        if path=='/auth/v1/token':body=session
        elif path=='/auth/v1/user':body=user
        elif path=='/auth/v1/logout':return await route.fulfill(status=204,headers=headers)
        elif path=='/rest/v1/profiles':
            body=[{'id':host,'username':names[host]}] if 'in.' in parts.query else {'id':uid,'is_admin':False,'username':names[uid]}
        elif path=='/rest/v1/farms':
            target=query.get('owner_id',['eq.'+uid])[0].replace('eq.','');body={'snapshot':copy.deepcopy(state.get(target,state[uid]))}
        elif path=='/rest/v1/farm_removed_accounts':body=None
        elif path=='/rest/v1/coop_rooms':
            body=[{'owner_id':host}] if query.get('owner_id',[''])[0].startswith('in.') else ({'owner_id':player} if uid==player and not guest else None)
        elif path=='/rest/v1/friend_requests':
            body=[{'id':'44444444-4444-4444-8444-444444444444','sender_id':player,'recipient_id':host,'status':'accepted'}] if uid==player and guest else []
        elif path=='/rest/v1/farm_upgrade_settings':body=[{'key':'character-'+id,'price':25000} for id in skins]
        elif path=='/rest/v1/item_sale_settings':body=[{'item_id':'character:'+id,'enabled':True} for id in skins]
        elif path=='/rest/v1/farm_characters':body={'selected':selected[uid],'unlocked':list(unlocked[uid])}
        elif path=='/rest/v1/rpc/save_game_farm':
            state[uid]=copy.deepcopy(args['state']);writes.append((uid,'save'))
        elif path=='/rest/v1/rpc/farm_choose_character':
            id=args['outfit']
            if id.startswith('owner-') and id not in unlocked[uid]:state[uid]['gold']-=25000;unlocked[uid].append(id)
            selected[uid]=id;writes.append((uid,'character'));body={'selected':id,'unlocked':unlocked[uid],'gold':state[uid]['gold']}
        elif path=='/rest/v1/rpc/farm_is_staff':body=uid==admin
        elif path=='/rest/v1/rpc/farm_staff_roster':
            assert uid==admin;body=[{'id':player,'name':names[player],'online':True,'warpable':True}]
        elif path=='/rest/v1/rpc/farm_observe':
            assert uid==admin;body=[{'id':player,'name':names[player],'online':True,'gold':999,'items':{},'seeds':{},'hoes':{},'outfit':selected[player]}]
        elif path=='/rest/v1/rpc/farm_staff_walk':
            assert uid==admin and args['p_target']==player
            if args.get('p_map'):
                assert args['p_map']==active_region
                lease={'id':admin,'name':names[admin],'x':args['px'],'y':args['py'],'hidden':args['p_hidden'],'map':args['p_map']}
            else:lease=None
            x,y=positions[player]
            body={'id':player,'map':active_region,'name':names[player],'x':x,'y':y,'revision':'r1','state':None if args.get('p_revision')=='r1' else {'plots':[],'houseLevel':2},'peers':[{'id':player,'name':names[player],'x':x,'y':y,**appearance(player)}]}
        elif path=='/rest/v1/rpc/farm_staff_walk_leave':lease=None
        elif path=='/rest/v1/rpc/farm_publish_presence_with_staff':
            if uid==player:
                positions[player]=(args['px'],args['py']);active_region=args.get('room') or player
                body=[{k:v for k,v in lease.items() if k not in ['hidden','map']}|appearance(admin)] if lease and not lease['hidden'] and lease['map']==active_region else []
            else:body=[]
        elif path=='/rest/v1/rpc/coop_join':active_region=args['target'];body=None
        elif path=='/rest/v1/rpc/coop_growth_percent':body=20
        elif path=='/rest/v1/rpc/farm_plot_quota':body={'limit':24,'otherTilled':0,'otherPlanted':0}
        elif path=='/rest/v1/rpc/farm_santa_rewards_draw':body={'status':'complete','awards':[]}
        elif path.startswith('/rest/v1/rpc/'):body=None
        elif path.startswith('/rest/v1/'):body=[]
        await route.fulfill(status=status,headers=headers,body=json.dumps(body))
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
                if topic.startswith('realtime:coop-'):socket.send(json.dumps([join,None,topic,'presence_state',{}]))
            elif event in ('heartbeat','phx_leave','presence','broadcast'):socket.send(json.dumps([join,ref,topic,'phx_reply',{'status':'ok','response':{}}]))
        socket.on_message(incoming)
    async def init(uid):
        page=pages[uid]
        await page.route('https://mock.invalid/**',lambda route:handler(route,uid))
        await page.route_web_socket('wss://mock.invalid/**',ws)
        page.on('pageerror',lambda e:errors.append(str(e)))
        await page.goto(url);await page.locator('#gate-username').fill(names[uid]);await page.locator('#gate-password').fill('fakepass123');await page.locator('#login-submit').click()
        await page.locator('body.game-ready').wait_for(state='attached',timeout=30000);await page.locator('#farm-load-status').wait_for(state='hidden',timeout=30000)
        await page.locator('#start-screen').wait_for(state='hidden');await page.wait_for_timeout(1800)
        # Test-only instrumentation: inspect the real Phaser objects, not an app hook.
        await page.evaluate("""async()=>{const src=performance.getEntriesByType('resource').find(e=>e.name.includes('/phaser.js'));const Phaser=(await import(src.name)).default;const proto=Phaser.GameObjects.Sprite.prototype,original=proto.setFrame;proto.setFrame=function(frame,...args){if(this.scene?.walkPeers)window.walkScene=this.scene;return original.call(this,frame,...args)}}""")
        await page.wait_for_function("!!window.walkScene",timeout=10000)
    await asyncio.gather(init(player),init(admin))
    receiver=pages[player];staff=pages[admin]
    if guest:
        await aclick_farm_menu(receiver,'account')
        await receiver.locator('.account-tabs button[data-tab=friends]').click()
        await receiver.locator('[data-action=visit-friend]').click()
        await expect(receiver.locator('#coop-location')).to_be_visible()
        await receiver.wait_for_timeout(1800)
    async def select_skin(id):
        if selected[admin]==id:return
        await staff.mouse.click(640,160);await expect(staff.locator('#shop-panel[data-mode=house]')).to_be_visible(timeout=10000)
        await staff.locator('[data-house-tab=characters]').click()
        await staff.locator('[data-outfit="'+id+'"]').click()
        await expect(staff.locator('[data-character-id="'+id+'"]')).to_contain_text('กำลังใช้')
        await staff.locator('#shop-close').click()
    async def select_effect(id):
        await aclick_farm_menu(staff,'inventory')
        button=staff.locator('[data-wing-toggle="'+id+'"]')
        if await button.get_attribute('aria-pressed')!='true':await button.click()
        await expect(button).to_have_attribute('aria-pressed','true');await staff.locator('#shop-close').click()
    async def warp(hidden=False):
        await aclick_farm_menu(staff,'staff')
        await expect(staff.locator('.staff-player-list')).to_be_visible()
        toggle=staff.locator('.staff-visibility-toggle input')
        if hidden:await toggle.check()
        else:await toggle.uncheck()
        await staff.get_by_role('button',name='วาร์ปไปหา',exact=True).click()
        await expect(staff.locator('body.staff-visiting')).to_have_count(1)
        await staff.wait_for_timeout(1800)
    async def back():
        await staff.locator('#staff-follow button').click();await expect(staff.locator('body.staff-visiting')).to_have_count(0,timeout=10000)
        await receiver.wait_for_function("(id)=>!window.walkScene.walkPeers.has(id)",arg=admin,timeout=8000)
        await staff.wait_for_timeout(500)
    os.makedirs('work/staff-appearance',exist_ok=True)
    combos=list(zip(skins,effects)) + [(skins[0],effects[-1])]
    if guest:combos=[(skins[3],'sakura-wings')]
    for skin,wing in combos:
        await select_skin(skin);await select_effect(wing)
        await warp()
        check(state[admin].get('equippedWing')==wing,'fashion saved before warp: '+wing)
        start_writes=len(writes)
        await receiver.wait_for_function("""([id,skin,wing])=>{const p=window.walkScene.walkPeers.get(id);return p?.sprite.texture.key===skin&&p.renderedWing===wing&&p.layers?.some(g=>g?.visible&&g.commandBuffer?.length>0)}""",arg=[admin,skin,wing],timeout=10000)
        await staff.wait_for_function("""id=>{const p=window.walkScene.walkPeers.get(id);return p?.sprite.texture.key==='owner-catroyal'&&p.renderedWing==='wing01'&&p.hat===true&&p.layers?.some(g=>g?.visible&&g.commandBuffer?.length>0)}""",arg=player,timeout=10000)
        check(True,'real reciprocal sprite + active fashion graphics: '+skin+' '+wing+(' guest-map' if guest else ' home-map'))
        await receiver.screenshot(path=f'work/staff-appearance/receiver-{skin}-{wing}-{guest}.png')
        await staff.screenshot(path=f'work/staff-appearance/staff-{skin}-{wing}-{guest}.png')
        await receiver.evaluate("(id)=>{window.oldWalkLayers=window.walkScene.walkPeers.get(id).layers}",admin)
        await staff.keyboard.down('d');await staff.wait_for_timeout(600);await staff.keyboard.up('d');await staff.wait_for_timeout(1600)
        check(len([x for x in writes[start_writes:] if x[0]==admin])==0,'staff visit adds no farm writes')
        await back()
        check(await receiver.evaluate("window.oldWalkLayers.every(g=>!g||!g.scene)"),'leaving destroys visitor effect graphics')
    await warp(hidden=True);await receiver.wait_for_timeout(2300)
    check(await receiver.evaluate("(id)=>!window.walkScene.walkPeers.has(id)",admin),'hidden staff stays completely invisible')
    await back();check(not errors,'no browser errors '+str(errors))
    for page in pages.values():await page.close()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('ADMIN_TEST_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        await run(browser,False);await run(browser,True);await browser.close()
asyncio.run(main())
