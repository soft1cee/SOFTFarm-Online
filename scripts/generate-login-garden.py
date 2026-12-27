"""Deterministic, original SOFTFarm golden-hour pixel art.
Run from the repo with Pillow and the project's TypeScript dependency installed.
The actual cottage geometry and existing farmer avatar keep the scene in-world.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import math,random,json,subprocess

ROOT=Path(__file__).resolve().parents[1]
W,H=480,270
rng=random.Random(622)
im=Image.new('RGB',(W,H));d=ImageDraw.Draw(im)
def rgb(s):return tuple(bytes.fromhex(s.lstrip('#')))
def blend(a,b,t):return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
def shade(c,n):return tuple(max(0,min(255,x+n)) for x in c)
def box(x,y,w,h,c):
    if w>0 and h>0:d.rectangle((int(x),int(y),int(x+w-1),int(y+h-1)),fill=c)
def poly(points,c):d.polygon([(int(x),int(y)) for x,y in points],fill=c)
def line(points,c,width=1):d.line([(int(x),int(y)) for x,y in points],fill=c,width=width)
def pixellipse(cx,cy,rx,ry,c,step=2):
    for y in range(round(cy-ry),round(cy+ry)+1,step):
        k=(y-cy)/max(1,ry)
        if abs(k)<=1:
            half=round(rx*math.sqrt(1-k*k)/step)*step
            box(cx-half,y,half*2+1,step,c)
def sun_disk(cx,cy,r,c):
    pixellipse(cx,cy,r,r,c,1)

# Amber horizon, rose dusk clouds, smoky violet high sky; pixel-banded gradient.
stops=[(0,rgb('665a73')),(41,rgb('b77e87')),(83,rgb('e9a479')),(122,rgb('f4cb85')),(151,rgb('ddad79'))]
for y in range(0,152,2):
    for (a,ca),(b,cb) in zip(stops,stops[1:]):
        if a<=y<=b:box(0,y,W,2,blend(ca,cb,(y-a)/(b-a)));break
# Soft concentric glow, dithered around a warm pixel sun.
for r,c in [(43,'ecb17c'),(38,'f3bf83'),(34,'ffd79b'),(29,'ffe8b0')]:
    sun_disk(98,63,r,rgb(c))
for _ in range(260):
    ang=rng.random()*math.tau;r=rng.uniform(34,49)
    x=int(98+math.cos(ang)*r);y=int(63+math.sin(ang)*r)
    if rng.random()<.4:box(x,y,rng.choice([1,2]),1,rgb('f1c287'))
# Lazy pixel clouds with golden undersides.
def cloud(x,y,w,h):
    c=rgb('d39486');hi=rgb('efb498');lo=rgb('bf8180')
    poly([(x,y+h//2),(x+w//6,y+h//2),(x+w//6,y+h//4),(x+w//3,y+h//4),(x+w//3,y),(x+w*2//3,y),(x+w*2//3,y+h//4),(x+w*5//6,y+h//4),(x+w*5//6,y+h//2),(x+w,y+h//2),(x+w,y+h),(x,y+h)],c)
    box(x+w//5,y+h//2,w*3//5,2,hi);box(x+w//9,y+h-2,w*7//9,2,lo)
cloud(12,23,101,11);cloud(185,35,110,10);cloud(311,18,116,13);cloud(329,62,78,9)
# Distant mountains and layered softly lit hills.
poly([(0,118),(0,105),(24,99),(55,77),(90,103),(118,96),(151,69),(176,94),(202,104),(231,80),(258,93),(278,80),(315,103),(348,79),(378,99),(410,83),(448,105),(480,87),(480,145),(0,145)],rgb('8e7580'))
poly([(0,127),(0,111),(31,116),(63,101),(93,115),(137,108),(164,114),(199,93),(245,116),(283,111),(313,95),(347,114),(384,102),(423,119),(480,106),(480,151),(0,151)],rgb('8b9270'))
poly([(0,133),(0,127),(39,117),(82,130),(128,111),(166,121),(207,126),(252,115),(290,130),(336,120),(371,112),(425,125),(480,121),(480,160),(0,160)],rgb('73855e'))
# Foreground hills and meadows.
for y in range(130,H):
    k=(y-130)/(H-130)
    box(0,y,W,1,blend(rgb('a7a361'),rgb('607f4c'),k))
poly([(0,151),(54,137),(116,140),(163,146),(209,133),(256,143),(296,139),(340,150),(396,142),(480,151),(480,178),(0,178)],rgb('82965c'))
poly([(0,179),(49,153),(103,157),(156,154),(198,160),(240,150),(296,159),(349,155),(406,168),(480,157),(480,195),(0,195)],rgb('91a061'))
# Windy grass pixel specks, warm side and cool foreground.
for _ in range(2100):
    x=rng.randrange(W);y=rng.randrange(137,H)
    c=rng.choice(['9baf67','758d50','b1bb73','6f874e','a69e59','5b7b4d'])
    box(x,y,rng.choices([1,2,3],[5,4,1])[0],rng.choice([1,1,2]),rgb(c))
# Atmospheric distant tree silhouettes.
def tree(x,y,s=1,muted=False,foreground=False):
    # x,y at base; integer pixel clusters; offset shadows.
    c=[rgb(k) for k in (['65705c','7b8460','a39867','bdab74'] if muted else ['314d39','476c43','668648','91a45d','b4b867'])]
    tw=max(3,round(10*s));th=round(44*s)
    pixellipse(x+round(9*s),y+1,round(34*s),round(8*s),rgb('516b40'),2)
    box(x-tw//2,y-th,tw,th,rgb('694d39'));box(x-tw//2,y-th,round(tw*.3)+1,th,rgb('a3744d'))
    # Irregular round pixel canopy, layered shadow to light.
    cy=y-round(43*s)
    pixellipse(x,cy+round(5*s),round(28*s),round(28*s),c[0],2)
    lobes=[(-17,2,17,20),(13,1,18,20),(-9,-18,20,19),(7,-13,19,20),(0,12,23,16)]
    for i,(dx,dy,rx,ry) in enumerate(lobes):
        pixellipse(x+round(dx*s),cy+round(dy*s),max(2,round(rx*s)),max(2,round(ry*s)),c[1],2)
    for dx,dy,rx,ry in [(-15,-9,15,14),(1,-22,17,13),(10,-7,13,12),(-5,6,17,12)]:
        pixellipse(x+round(dx*s),cy+round(dy*s),max(2,round(rx*s)),max(2,round(ry*s)),c[2],2)
    for dx,dy,rx,ry in [(-10,-23,11,8),(-20,-9,9,8),(2,-17,9,7),(-3,-4,10,8)]:
        pixellipse(x+round(dx*s),cy+round(dy*s),max(2,round(rx*s)),max(2,round(ry*s)),c[-1],2)
    # Texture only within canopy core.
    for _ in range(max(35,int(140*s*s))):
        dx=rng.uniform(-25,23)*s;dy=rng.uniform(-27,23)*s
        if (dx/(28*s))**2+(dy/(29*s))**2<.8:
            col=rng.choice(c[1:]);box(x+dx,cy+dy,rng.choice([1,2]),1,col)
    if foreground:
        for i in range(5):
            dx=rng.randint(-19,17)*s;dy=rng.randint(-13,12)*s
            box(x+dx,cy+dy,2,3,rgb('ce8665'));box(x+dx,cy+dy,1,1,rgb('efc389'))
for x,y,s in [(10,147,.35),(31,143,.45),(49,145,.34),(235,147,.35),(252,144,.42),(274,149,.38),(289,143,.32),(317,146,.45),(337,143,.38),(374,151,.45),(400,143,.42),(438,149,.5),(465,145,.45)]:
    tree(x,y,s,True)
# Pond with stepped outline, rippled dusk reflections and lily pads.
pond=[(275,190),(290,176),(321,172),(347,178),(373,176),(405,191),(418,211),(413,235),(393,252),(362,260),(331,254),(310,248),(289,251),(273,238),(266,219)]
poly(pond,rgb('5a734b'))
poly([(280,192),(294,179),(321,176),(347,182),(373,180),(400,194),(414,212),(409,232),(391,248),(361,255),(334,250),(312,244),(291,247),(278,237),(270,219)],rgb('bcaa73'))
poly([(284,194),(296,183),(320,180),(347,186),(373,184),(396,197),(408,213),(404,230),(389,244),(361,251),(334,246),(315,240),(293,242),(282,234),(275,219)],rgb('537f79'))
poly([(301,186),(324,184),(346,190),(371,188),(390,199),(401,215),(397,227),(380,240),(353,244),(328,233),(306,235),(286,224),(282,209)],rgb('659b8a'))
# constrained ripples using mask of water, each gold reflection shorter than depth.
for _ in range(240):
    x=rng.randrange(278,409);y=rng.randrange(184,250)
    old=im.getpixel((x,y))
    if old not in [rgb('537f79'),rgb('659b8a')]:continue
    length=rng.randint(2,11)
    col=rgb(rng.choice(['b8ba8a','89aea0','d3be8b','4e8c83','6ea79b']))
    for dx in range(length):
        if x+dx<W and im.getpixel((x+dx,y)) in [rgb('537f79'),rgb('659b8a')]:box(x+dx,y,1,1,col)
for x,y in [(287,212),(318,202),(360,215),(385,230),(337,236)]:
    pixellipse(x,y,5,3,rgb('426d49'),1);box(x-2,y-1,4,2,rgb('769d5a'));box(x+1,y-3,3,2,rgb('f0c8ac'));box(x+2,y-2,1,1,rgb('ffe0a5'))
for x,y in [(283,190),(300,179),(403,205),(394,243),(315,245),(275,226)]:
    for dx in [0,2,5]:
        box(x+dx,y-5-rng.randrange(3),1,7,rgb('536e42'));box(x+dx,y-8,2,3,rgb('97704c'))
# Dusty curved path from the front door towards lower meadow.
path=[(160,169),(181,169),(191,189),(198,207),(189,229),(210,270),(150,270),(155,246),(174,225),(176,205),(159,188)]
poly(path,rgb('aa925f'));poly([(163,169),(178,169),(188,189),(195,207),(185,229),(205,270),(155,270),(160,246),(177,225),(179,205),(162,188)],rgb('d1b279'))
for _ in range(250):
    x=rng.randrange(151,207);y=rng.randrange(175,H)
    if im.getpixel((x,y))==rgb('d1b279'):box(x,y,rng.choice([1,2,3]),1,rgb(rng.choice(['e3c38e','bb9c6a','bca16f'])))
# Two garden beds in foreground; field rows are original geometry.
def bed(x,y,cols,rows,variant):
    # Staggered beds with little individual soil tiles in the game's style.
    for r in range(rows):
        for c in range(cols):
            xx=x+c*14+r*2;yy=y+r*13
            box(xx,yy,12,11,rgb('654c38'));box(xx+1,yy+1,10,8,rgb('9a7048'));box(xx+1,yy+1,10,1,rgb('c29259'))
            box(xx+3,yy+7,7,1,rgb('785537'))
            if variant==0:
                for dx,dy in [(4,2),(7,1),(6,5)]:
                    box(xx+dx,yy+dy,2,4,rgb('547c45'));box(xx+dx-1,yy+dy,4,2,rgb('7d9a52'))
                box(xx+6,yy+2,2,2,rgb('b3bc71'))
            elif variant==1:
                for dx,dy in [(4,3),(7,1),(8,5)]:
                    box(xx+dx,yy+dy,1,5,rgb('8f914b'));box(xx+dx-1,yy+dy,3,3,rgb('e2ae62'))
            else:
                box(xx+4,yy+2,5,5,rgb('4e7944'));box(xx+2,yy+4,3,2,rgb('74984f'));box(xx+6,yy+4,3,3,rgb('cf7752'));box(xx+7,yy+4,1,1,rgb('f2ad71'))
bed(17,186,8,5,0);bed(219,183,3,4,2);bed(29,254,5,2,1)
# Timber garden rails, sloped with the land.
def fence(points):
    for (x0,y0),(x1,y1) in zip(points,points[1:]):
        dx=x1-x0;dy=y1-y0;n=max(1,round(math.hypot(dx,dy)/14))
        line([(x0,y0-6),(x1,y1-6)],rgb('684936'),2);line([(x0,y0-7),(x1,y1-7)],rgb('c59461'),1)
        line([(x0,y0-2),(x1,y1-2)],rgb('684936'),2);line([(x0,y0-3),(x1,y1-3)],rgb('b68050'),1)
        for i in range(n+1):
            x=round(x0+dx*i/n);y=round(y0+dy*i/n)
            box(x-1,y-11,3,13,rgb('553c2e'));box(x,y-10,1,11,rgb('ce9e65'))
fence([(9,181),(132,181),(144,250),(17,250),(9,181)])
# Same actual, redesigned Level 2 cottage from the in-game art code.
js="""
import fs from 'node:fs';import ts from 'typescript';
const src=fs.readFileSync('src/world/houseArt.ts','utf8');
const out=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const m=await import('data:text/javascript;base64,'+Buffer.from(out).toString('base64'));
console.log(JSON.stringify(m.cottageArtwork(m.cottageSpan(2),2)));
"""
marks=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT,text=True))
# Shadow toward the southeast, then exact original art rendered onto a transparent canvas.
pixellipse(178,182,75,10,rgb('60784b'),2)
home=Image.new('RGBA',(240,240));hd=ImageDraw.Draw(home)
for m in marks:
    hue=((m['color']>>16)&255,(m['color']>>8)&255,m['color']&255)
    hue=blend(hue,rgb('edc18c'),.10);col=(*hue,round(m['alpha']*255))
    x=m['x']+8;y=m['y']+120;w=m['w'];h=m['h']
    if m['kind']=='rect':hd.rectangle((x,y,x+w-1,y+h-1),fill=col)
    else:hd.ellipse((x-w/2,y-h/2,x+w/2,y+h/2),fill=col)
home=home.resize((132,132),Image.Resampling.NEAREST)
im.paste(home,(105,52),home);d=ImageDraw.Draw(im)
# Existing farmer sprite/avatar, tucked onto the path facing the viewer.
avatar=Image.open(ROOT/'public/favicon.png').convert('RGBA')
avatar=avatar.resize((22,25),Image.Resampling.NEAREST)
pixellipse(172,204,9,3,rgb('6b7450'),1)
im.paste(avatar,(161,180),avatar);d=ImageDraw.Draw(im)
# Flower accents around paths and trees, no repetitive perfect circles.
for x,y in [(8,160),(87,171),(142,196),(211,167),(253,164),(267,251),(425,260),(443,177),(73,261),(5,254)]:
    for i in range(7):
        dx=rng.randrange(-9,10);dy=rng.randrange(-6,7)
        box(x+dx,y+dy+1,1,3,rgb('63864a'));box(x+dx-1,y+dy,3,2,rgb(rng.choice(['f1c58b','eab3a0','f5dda1','d98683'])))
        box(x+dx,y+dy,1,1,rgb('ffe8b2'))
# Foreground canopy frames the scene, small side trees warm and grounded.
tree(4,178,.92,False,True);tree(459,176,1.28,False,True);tree(435,270,1.03,False,True)
# Small handmade sign beside pathway and garden.
box(199,191,3,16,rgb('6d4a36'));box(192,184,19,10,rgb('553d2f'));box(193,185,17,8,rgb('b98957'));box(196,188,11,1,rgb('f0c691'))
# Atmospheric glowing speckles are small and sparse, not bright distractions.
for _ in range(55):
    x=rng.randrange(8,470);y=rng.randrange(142,H-6)
    if rng.random()<.4:box(x,y,1,1,rgb('eed49b'))

out=ROOT/'public/assets/login-garden.png'
im.save(out,optimize=True)
print(out, out.stat().st_size, 'bytes')
