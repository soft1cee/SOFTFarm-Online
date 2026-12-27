"""Deterministic original SOFTFarm premium pixel sprites. Pillow only.
Draw at 32x48 using hand-authored pixel clusters; nearest-neighbour 2x export.
Four rows: south/east/west/north. Four cols: idle, walk A, walk B, work.
No external references or assets; rerun from repository root.
"""
from pathlib import Path
from PIL import Image, ImageDraw
R=Path(__file__).resolve().parents[1]/'public/assets/characters'
R.mkdir(parents=True,exist_ok=True)
OUT='#302334'
styles={
 'owner-moonfox':dict(main='#354964',light='#526d86',shadow='#26334a',accent='#bae5df',gold='#e6cd83',skin='#e89958',skinshadow='#b85d39',highlight='#f4bd77',shoe='#384554',cape='#1f334b'),
 'owner-mushroom':dict(main='#44734e',light='#66975d',shadow='#294b40',accent='#f9d9a8',gold='#e3bc68',skin='#e9b37c',skinshadow='#bb7755',highlight='#ffd7a2',shoe='#5a463b',cape='#355c46'),
 'owner-starlight':dict(main='#536279',light='#8594a9',shadow='#364255',accent='#74e0e6',gold='#eacb99',skin='#a6c8d0',skinshadow='#6b879e',highlight='#e6f3e9',shoe='#455064',cape='#424d6a'),
 'owner-catroyal':dict(main='#85495d',light='#b16b78',shadow='#59374c',accent='#f5d5b0',gold='#f2c26e',skin='#f7dfb0',skinshadow='#cead89',highlight='#fff4d8',shoe='#6b4955',cape='#743b60')
}

def side_sprite(name,p,pose):
    """True right profile. Near/far limbs overlap at idle; the torso is
    narrow under the head instead of retaining the front-facing shoulder span.
    The feet stay on the original y=45 ground anchor in every pose."""
    im=Image.new('RGBA',(32,48));d=ImageDraw.Draw(im)
    h=-1 if pose in (1,2) else 0
    work=pose==3
    main,light,sh,acc,gold,skin,ss,hi,shoe,cape=[p[x] for x in ['main','light','shadow','accent','gold','skin','skinshadow','highlight','shoe','cape']]
    def P(points,c):d.polygon([(x,y+h) for x,y in points],fill=c)
    def B(b,c):d.rectangle((b[0],b[1]+h,b[2],b[3]+h),fill=c)
    # Identity details behind body: tail, folded cloak, compact backpack.
    if name=='owner-moonfox':
        P([(12,33),(8,30),(4,31),(1,34),(2,38),(5,41),(9,40),(13,37)],OUT)
        P([(11,34),(8,31),(4,32),(2,35),(3,38),(6,40),(9,39),(12,37)],ss)
        P([(4,32),(2,35),(3,38),(5,39),(6,36),(6,33)],'#fff0cf')
    elif name=='owner-catroyal':
        P([(12,33),(8,34),(5,32),(5,28),(7,26),(9,28),(8,30),(9,31),(12,30)],OUT)
        P([(11,33),(8,33),(6,31),(6,28),(7,27),(8,29),(7,30),(9,32),(11,31)],skin)
        P([(12,25),(9,27),(8,36),(10,39),(18,39),(19,35),(15,27)],OUT)
        P([(12,26),(10,28),(9,36),(11,38),(17,38),(18,35),(14,28)],cape)
        B((10,35,11,36),gold)
    elif name=='owner-mushroom':
        P([(12,24),(9,26),(8,34),(9,38),(12,39),(18,37),(18,27)],OUT)
        P([(12,25),(10,27),(9,34),(10,37),(12,38),(17,36),(17,27)],cape)
        B((10,28,11,34),light)
    elif name=='owner-starlight':
        P([(10,26),(12,25),(15,26),(15,35),(10,36),(8,34),(8,28)],OUT)
        P([(10,27),(12,26),(14,27),(14,34),(10,35),(9,33),(9,28)],sh)
        B((10,28,12,30),light);B((10,32,12,33),acc)
    # In profile the two legs occupy nearly the same x when idle and trade
    # distinct forward/back foot positions while walking.
    stride=3 if pose==1 else -3 if pose==2 else 0
    def leg(x,lift,far):
        y=45-lift
        d.polygon([(x,35+h),(x+4,35+h),(x+4,y-3),(x+7,y-2),(x+7,y),(x-1,y),(x-1,y-3)],fill=OUT)
        d.rectangle((x,36+h,x+3,y-3),fill=sh if far else main)
        d.rectangle((x,y-2,x+5,y-1),fill=shoe)
        d.rectangle((x+1,37+h,x+1,y-4),fill=light if not far else sh)
        d.rectangle((x+1,y-2,x+4,y-2),fill=sh if far else gold if name=='owner-catroyal' else light)
    leg(13-stride,1 if pose==1 else 0,True)
    # Far forearm remains visibly behind the narrow torso, never a second
    # frontal shoulder. Work uses a compact forward gesture.
    # Near arm counters the near stepping leg. Far arm stays behind torso.
    swing=-2 if pose==1 else 2 if pose==2 else 0
    P([(13,25),(16,25),(16-swing,31),(17-swing,34),(14-swing,35),(12-swing,32)],OUT)
    P([(14,26),(15,26),(15-swing,31),(16-swing,33),(14-swing,34),(13-swing,32)],sh)
    # True profile torso, 11px across the shoulders versus the broad front.
    P([(13,23),(18,23),(21,27),(20,35),(18,39),(12,39),(10,35),(10,27)],OUT)
    P([(14,24),(18,24),(20,27),(19,35),(17,38),(13,38),(11,34),(11,27)],main)
    P([(11,27),(13,25),(14,34),(12,36),(11,34)],sh)
    B((17,27,19,32),light);B((12,34,19,35),sh);B((17,34,19,35),gold)
    if name=='owner-moonfox':
        P([(11,24),(15,26),(19,24),(20,25),(18,28),(13,27)],OUT)
        P([(12,24),(15,26),(19,25),(18,27),(13,26)],acc)
        B((11,26,12,30),acc);B((11,29,12,30),'#779eab')
        B((17,27,18,28),gold)
    elif name=='owner-mushroom':
        P([(12,24),(15,27),(19,24),(20,26),(17,29),(13,28)],OUT)
        P([(13,25),(15,27),(19,25),(19,26),(16,28),(13,27)],light)
        P([(16,30),(19,30),(18,37),(15,37)],'#a5a469')
        B((15,35,18,35),gold)
    elif name=='owner-starlight':
        B((16,28,19,31),OUT);B((17,28,19,30),acc);B((18,28,19,28),'#d8fff0')
        B((13,36,15,37),acc)
    else:
        P([(12,25),(14,24),(20,31),(19,33),(17,33),(12,28)],gold)
        B((13,25,14,26),hi);B((18,31,19,33),'#e3a1b4');B((17,32,20,32),'#f4dc90')
        B((14,35,18,36),acc)
    leg(14+stride,1 if pose==2 else 0,False)
    # The nearer arm begins at one shoulder. It swings around the body's
    # center and extends forward only for the work pose.
    if work:
        P([(14,25),(18,25),(20,29),(23,27),(25,28),(25,31),(21,33),(18,33),(14,30)],OUT)
        P([(15,26),(17,26),(19,30),(22,29),(24,29),(23,31),(21,32),(18,32),(15,30)],light)
        B((22,28,24,30),skin)
    else:
        P([(14,25),(18,25),(18+swing,31),(19+swing,34),(17+swing,36),(14+swing,35),(13+swing,32)],OUT)
        P([(15,26),(17,26),(17+swing,31),(18+swing,34),(16+swing,35),(14+swing,32)],light)
        B((15+swing,33,17+swing,34),sh);B((15+swing,35,17+swing,35),skin)
    # Smaller profile head: one near eye/ear, a visible snout or nose and
    # curved back of skull. No duplicate frontal eye/helmet fittings.
    if name=='owner-moonfox':
        P([(10,12),(10,5),(12,3),(16,5),(18,10),(20,7),(22,9),(23,14),(26,17),(26,20),(23,23),(14,23),(10,19)],OUT)
        P([(11,12),(11,5),(12,4),(15,6),(17,11),(20,8),(21,10),(22,15),(25,17),(25,20),(22,22),(14,22),(11,19)],skin)
        P([(12,6),(14,7),(15,11),(12,10)],'#fbc99d')
        P([(11,18),(15,17),(18,20),(24,18),(25,20),(22,22),(15,22)],'#fff0cf')
        B((21,15,21,16),OUT);B((25,18,25,19),OUT);B((18,12,20,12),hi)
    elif name=='owner-mushroom':
        P([(11,12),(20,12),(22,15),(23,18),(22,21),(19,24),(14,23),(10,19)],OUT)
        P([(12,13),(19,13),(21,15),(22,18),(21,21),(19,23),(14,22),(11,19)],skin)
        P([(11,14),(14,15),(14,20),(13,22),(11,19)],'#694435')
        B((20,17,20,18),OUT);B((21,20,22,20),ss)
        # Oval cap is wide enough to identify, but no longer a flat front brim.
        P([(5,12),(7,8),(11,4),(15,2),(20,2),(25,5),(27,9),(28,13),(26,16),(7,16),(5,14)],OUT)
        P([(6,12),(8,8),(12,5),(15,3),(20,3),(24,6),(26,9),(27,13),(25,15),(8,15),(6,14)],'#b94e52')
        P([(8,9),(12,6),(16,4),(20,4),(23,6),(24,8),(19,7),(14,7),(10,11)],'#e27a63')
        B((7,13,25,14),'#e4bb89');B((9,15,24,15),'#b68b68')
        P([(10,8),(12,7),(14,8),(13,10),(10,10)],'#f9e8bd')
        P([(17,5),(19,5),(21,7),(19,9),(17,8)],'#f9e8bd')
        P([(24,10),(25,9),(26,10),(26,12),(24,12)],'#f9e8bd')
        P([(7,11),(5,10),(6,7),(8,6),(9,8),(8,11)],OUT)
        P([(7,10),(6,9),(7,7),(8,7),(8,9)],'#76a65e')
    elif name=='owner-starlight':
        P([(12,4),(19,4),(23,7),(25,12),(25,19),(22,23),(12,23),(9,20),(8,15),(8,10),(10,7)],OUT)
        P([(12,5),(19,5),(22,8),(24,12),(24,18),(21,22),(12,22),(10,20),(9,15),(9,10),(11,8)],'#8d9fb4')
        P([(12,6),(18,6),(21,8),(19,10),(11,10),(10,8)],'#d9eee8')
        B((10,12,12,18),'#576c86')
        P([(16,11),(22,10),(24,13),(24,18),(22,20),(16,20),(14,17),(14,13)],OUT)
        P([(17,12),(22,11),(23,13),(23,18),(21,19),(17,19),(15,17),(15,13)],'#274b60')
        B((18,13,22,14),acc);B((21,16,22,17),'#d5fff2');B((13,21,21,22),sh)
        B((14,2,18,5),OUT);B((15,3,17,4),acc);B((16,3,16,3),'#e4fff0')
        B((9,14,11,16),gold)
    else:
        P([(10,12),(10,5),(12,3),(16,5),(18,10),(20,6),(22,8),(23,14),(25,17),(25,21),(22,23),(14,23),(10,19)],OUT)
        P([(11,12),(11,5),(12,4),(15,6),(17,11),(20,7),(21,9),(22,15),(24,17),(24,20),(22,22),(14,22),(11,19)],skin)
        P([(12,6),(14,7),(15,10),(12,10)],'#d79ca2')
        P([(18,18),(22,17),(24,18),(24,20),(22,22),(18,22)],hi)
        B((21,15,21,17),OUT);B((24,19,24,19),'#b86e80')
        P([(12,8),(12,5),(15,6),(17,3),(19,6),(21,5),(22,8),(21,11),(13,11)],OUT)
        P([(13,8),(13,6),(15,7),(17,4),(19,7),(21,6),(21,9),(20,10),(14,10)],gold)
        B((15,8,19,9),'#f7ebb0');B((17,8,18,8),'#d8758b')
        P([(20,7),(22,5),(24,6),(24,9),(22,10),(20,9)],'#683b56')
        B((22,6,23,9),'#e6a0ad');B((21,7,24,8),'#e6a0ad');B((22,7,23,8),'#f6db9c')
    return im

def sprite(name,p,direction,pose):
    # Work pose bends the arms forward. Two walking poses trade a lifted foot.
    if direction=='west': return side_sprite(name,p,pose).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if direction=='east': return side_sprite(name,p,pose)
    im=Image.new('RGBA',(32,48)); d=ImageDraw.Draw(im)
    side=direction=='east'; back=direction=='north'; work=pose==3
    hop=1 if pose in (1,2) else 0
    h=-hop
    def rect(b,c):d.rectangle(tuple(b),fill=c)
    def poly(points,c):d.polygon(points,fill=c)
    def line(points,c,width=1):d.line(points,fill=c,width=width)
    def P(points,c):poly([(x,y+h) for x,y in points],c)
    def B(b,c):rect((b[0],b[1]+h,b[2],b[3]+h),c)
    main,light,sh,acc,gold,skin,ss,hi,shoe,cape=[p[x] for x in ['main','light','shadow','accent','gold','skin','skinshadow','highlight','shoe','cape']]
    # Rear elements first, so silhouettes are coherent behind torso.
    if name in ('owner-moonfox','owner-catroyal'):
        tailX=5 if side or back else 25
        if name=='owner-moonfox':
            if tailX==5:
                P([(11,33),(6,30),(2,32),(1,36),(3,40),(9,41),(12,37)],OUT)
                P([(10,34),(6,31),(3,33),(2,36),(4,39),(9,39),(11,37)],ss)
                P([(3,33),(2,36),(4,39),(6,39),(6,35)],'#fff0cf')
            else:
                P([(22,34),(26,29),(29,30),(31,34),(29,39),(25,41),(22,39)],OUT)
                P([(23,34),(26,30),(29,31),(30,34),(28,38),(25,40),(23,38)],ss)
                P([(26,30),(29,31),(30,34),(28,35),(26,34)],'#fff0cf')
        else:
            P([(23,34),(27,33),(29,30),(28,27),(26,27),(25,29),(26,31),(22,32)],OUT)
            P([(24,34),(27,32),(28,30),(27,28),(26,29),(27,31),(23,33)],skin)
    if name=='owner-mushroom':
        P([(5,26),(9,23),(23,23),(27,28),(26,37),(22,39),(10,39),(5,36)],OUT)
        P([(6,27),(10,24),(22,24),(25,28),(25,35),(22,38),(10,38),(6,35)],cape)
        P([(7,30),(9,26),(10,36),(7,35)],light)
    if name=='owner-catroyal':
        P([(5,27),(11,24),(21,24),(27,27),(27,37),(23,40),(9,40),(5,37)],OUT)
        P([(6,28),(11,25),(21,25),(26,28),(26,36),(23,39),(9,39),(6,36)],cape)
        B((6,34,7,36),gold);B((24,34,25,36),gold)
    # Boots: fixed ground anchor. Walking silhouettes shift foot by 1-2 pixels, never drifting.
    ldx=-1 if pose==1 else 1 if pose==2 else 0
    rdx=1 if pose==1 else -1 if pose==2 else 0
    if side:ldx*=2;rdx*=2
    for x,dx,lift in [(11,ldx,1 if pose==2 else 0),(18,rdx,1 if pose==1 else 0)]:
        y=45-lift
        poly([(x+dx,35+h),(x+5+dx,35+h),(x+5+dx,y-1),(x+6+dx,y-1),(x+6+dx,y),(x-1+dx,y),(x-1+dx,y-3)],OUT)
        rect((x+dx,36+h,x+4+dx,y-2),sh)
        rect((x+dx,y-3,x+4+dx,y-2),shoe)
        rect((x+dx,y-1,x+5+dx,y-1),gold if name=='owner-catroyal' else light)
        rect((x+dx+1,37+h,x+1+dx,y-4),light)
    # Body and raised work arm, shoulder seams.
    body=[(11,23),(20,23),(23,27),(23,35),(21,39),(10,39),(8,35),(8,27)]
    P(body,OUT)
    P([(12,24),(19,24),(22,27),(22,35),(20,38),(11,38),(9,35),(9,27)],main)
    P([(10,27),(12,25),(13,33),(11,36),(10,35)],light)
    P([(19,27),(21,27),(21,35),(20,37),(18,36)],sh)
    if not back:
        B((14,26,17,35),sh);B((15,27,16,32),acc)
        B((10,34,21,35),sh);B((14,34,17,35),gold)
        B((15,34,16,34),hi)
    else:
        B((12,25,19,35),sh);B((13,26,18,33),main)
        B((14,27,17,28),light);B((14,31,17,32),acc)
    if name=='owner-moonfox':
        # Silver scarf knot and crescent clasp.
        P([(10,24),(14,25),(17,24),(21,24),(20,27),(17,29),(14,28),(11,27)],OUT)
        P([(11,24),(14,26),(17,25),(20,24),(19,27),(16,28),(12,27)],acc)
        B((17,28,18,32),acc);B((18,30,19,31),'#779eab')
        if not back:B((14,28,15,30),gold);B((15,28,16,29),gold)
    elif name=='owner-mushroom':
        # Leaf green mantle with stitched apron and berry pouch.
        P([(9,24),(15,28),(22,24),(22,27),(17,31),(14,31),(9,27)],OUT)
        P([(10,25),(15,28),(21,25),(21,27),(16,30),(14,30),(10,27)],light)
        if not back:
            P([(11,30),(20,30),(20,37),(12,37)],'#a5a469')
            B((12,31,19,31),gold);B((14,33,17,35),'#777653')
            B((21,32,23,35),'#9c624b');B((22,32,22,33),gold)
    elif name=='owner-starlight':
        # Utility armor, visible bright chest cell and backpack.
        B((11,26,13,29),light);B((19,26,21,29),light)
        B((13,30,19,33),OUT);B((14,30,18,32),acc)
        B((15,30,17,30),'#d8fff0');B((11,36,13,37),acc);B((19,36,20,37),acc)
        if back or side:
            P([(8,27),(12,25),(16,26),(16,34),(10,36),(8,33)],OUT)
            P([(9,27),(12,26),(15,27),(15,33),(10,35),(9,33)],sh)
            B((10,28,14,30),light);B((11,31,13,32),acc)
    else:
        # Flower sash and cape fasteners.
        P([(10,25),(13,24),(22,32),(21,35),(18,34),(10,28)],gold)
        B((11,25,12,26),hi);B((18,31,20,33),'#ede1c3')
        B((19,30,19,34),'#e3a1b4');B((18,32,20,32),'#f4dc90')
        B((13,35,18,36),acc)
    swing=(1 if pose==1 else -1 if pose==2 else 0)
    def arm(x,y,dx,raised=False):
        if raised:
            P([(x,y),(x+4,y),(x+6+dx,y-4),(x+8+dx,y-4),(x+8+dx,y),(x+4,y+4),(x,y+4)],OUT)
            P([(x+1,y+1),(x+4,y+1),(x+6+dx,y-3),(x+7+dx,y-3),(x+7+dx,y),(x+4,y+3),(x+1,y+3)],main)
            B((x+6+dx,y-3,x+7+dx,y-1),skin)
        else:
            P([(x,y),(x+4,y),(x+4+dx,y+7),(x+3+dx,y+10),(x+dx,y+10),(x-1+dx,y+7)],OUT)
            P([(x+1,y+1),(x+3,y+1),(x+3+dx,y+6),(x+dx,y+7),(x+dx,y+6)],light)
            B((x+dx,y+7,x+3+dx,y+8),sh)
            B((x+dx,y+9,x+2+dx,y+9),skin)
    if side: arm(9,25,-swing);arm(19,25,swing,work)
    elif back:arm(6,25,swing,work);arm(22,25,-swing)
    else:arm(6,25,swing);arm(22 if not work else 20,25,-swing,work)
    # Head front/side/back all intentionally pixel-clustered.
    if name=='owner-moonfox':
        if side:
            P([(8,11),(9,4),(13,3),(17,10),(20,5),(23,7),(24,13),(28,17),(28,20),(25,23),(12,23),(8,19)],OUT)
            P([(9,12),(10,5),(13,5),(16,11),(20,7),(22,8),(23,14),(27,17),(27,20),(24,22),(13,22),(9,19)],skin)
            P([(10,6),(12,6),(14,11),(11,10)],'#fbc99d')
            P([(10,18),(14,17),(17,20),(24,18),(27,17),(27,20),(23,22),(14,22)],'#fff0cf')
            B((21,15,22,16),OUT);B((27,18,27,19),OUT);B((18,12,20,12),hi)
        else:
            P([(7,12),(6,5),(9,3),(14,10),(19,10),(24,3),(27,5),(26,12),(27,17),(24,22),(19,24),(12,24),(7,21),(5,17)],OUT)
            P([(8,12),(7,5),(9,4),(14,11),(19,11),(24,4),(26,5),(25,12),(26,17),(23,21),(19,23),(12,23),(8,20),(6,17)],skin)
            P([(8,6),(10,6),(12,10),(9,11)],'#f5b991');P([(24,6),(22,8),(21,10),(25,10)],'#f5b991')
            P([(9,12),(13,11),(16,13),(20,11),(24,12),(24,14),(8,14)],hi)
            if not back:
                P([(7,17),(12,16),(15,20),(17,20),(21,16),(25,17),(23,21),(19,23),(12,23),(8,20)],'#fff0cf')
                B((11,15,12,17),OUT);B((20,15,21,17),OUT);B((15,19,17,20),OUT);B((16,21,16,22),ss)
                B((9,18,10,18),'#d97352');B((22,18,23,18),'#d97352')
            else:
                P([(10,16),(21,16),(23,20),(19,23),(12,23),(9,20)],ss)
                B((13,19,18,20),hi)
    elif name=='owner-mushroom':
        # Face under a scarlet cap, with cream spots and asymmetrical leaf.
        hx=18 if side else 16
        P([(hx-7,12),(hx+6,12),(hx+8,16),(hx+6,22),(hx+2,24),(hx-4,23),(hx-8,19)],OUT)
        P([(hx-6,13),(hx+5,13),(hx+7,16),(hx+5,21),(hx+2,23),(hx-4,22),(hx-7,19)],skin)
        P([(hx-6,14),(hx-4,18),(hx-5,22),(hx-7,20)],'#694435')
        if back:
            P([(hx-6,13),(hx+6,13),(hx+7,20),(hx+4,23),(hx-4,23),(hx-7,20)],'#704935')
            B((hx-4,17,hx+4,19),'#91613e')
        elif side:
            B((hx+3,17,hx+4,18),OUT);B((hx+6,19,hx+6,19),ss)
        else:
            B((hx-4,17,hx-3,18),OUT);B((hx+3,17,hx+4,18),OUT)
            B((hx-6,20,hx-5,20),'#dc8d74');B((hx+5,20,hx+6,20),'#dc8d74');B((hx-1,21,hx+1,21),ss)
        P([(1,12),(3,8),(7,4),(12,2),(20,2),(26,5),(29,9),(31,13),(29,16),(3,16),(1,14)],OUT)
        P([(2,12),(4,8),(8,5),(12,3),(20,3),(25,6),(28,9),(30,13),(28,15),(4,15),(2,14)],'#b94e52')
        P([(4,9),(8,6),(12,4),(19,4),(24,6),(25,8),(18,7),(11,7),(6,11)],'#e27a63')
        B((3,13,28,14),'#e4bb89');B((5,15,26,15),'#b68b68')
        P([(7,8),(9,7),(11,8),(10,10),(7,10)],'#f9e8bd')
        P([(16,5),(19,5),(21,7),(19,9),(16,8)],'#f9e8bd')
        P([(24,10),(26,9),(28,10),(28,12),(25,12)],'#f9e8bd')
        P([(3,11),(1,10),(2,7),(5,6),(6,8),(5,11)],OUT)
        P([(3,10),(2,9),(3,7),(5,7),(5,9)],'#76a65e')
    elif name=='owner-starlight':
        P([(10,4),(21,4),(25,7),(27,12),(27,19),(23,23),(9,23),(5,19),(5,12),(7,7)],OUT)
        P([(11,5),(20,5),(24,8),(26,12),(26,18),(22,22),(10,22),(6,18),(6,12),(8,8)],'#8d9fb4')
        P([(11,6),(20,6),(23,8),(21,10),(9,10),(8,8)],'#d9eee8')
        B((8,12,10,18),'#576c86');B((22,12,24,18),'#576c86')
        if back:
            B((12,12,20,19),OUT);B((13,13,19,15),'#637b94');B((15,17,17,18),acc)
            B((10,20,21,21),'#697e98')
        else:
            if side:P([(14,11),(23,10),(26,13),(26,18),(23,20),(14,20),(12,17),(12,13)],OUT);P([(15,12),(23,11),(25,13),(25,18),(22,19),(15,19),(13,17),(13,13)],'#274b60');B((18,13,23,14),acc);B((22,16,23,17),'#d5fff2')
            else:P([(8,12),(11,10),(21,10),(25,12),(25,18),(21,21),(11,21),(7,18),(7,13)],OUT);P([(9,13),(12,11),(20,11),(24,13),(24,18),(20,20),(12,20),(8,18),(8,13)],'#274b60');B((11,14,13,16),acc);B((19,14,21,16),acc);B((14,18,18,18),'#87b7bf')
            B((10,21,21,22),sh)
        P([(14,2),(18,2),(18,6),(14,6)],OUT);B((15,3,17,5),acc);B((16,3,16,3),'#e4fff0')
        B((5,14,7,16),gold);B((25,14,27,16),gold)
    else:
        # Cream cat, flower crown, tufted ears.
        if side:
            P([(8,11),(9,4),(13,3),(17,9),(21,5),(24,7),(25,13),(28,17),(28,21),(24,23),(11,23),(7,19)],OUT)
            P([(9,12),(10,5),(13,5),(17,10),(21,7),(23,8),(24,14),(27,17),(27,20),(24,22),(12,22),(8,19)],skin)
            P([(11,6),(13,6),(14,10),(11,10)],'#d79ca2')
            P([(18,18),(24,17),(27,18),(27,20),(24,22),(18,22)],hi)
            B((23,15,24,17),OUT);B((27,19,27,19),'#b86e80')
        else:
            P([(7,12),(6,5),(9,3),(14,10),(19,10),(24,3),(27,5),(27,12),(28,17),(25,22),(20,24),(12,24),(7,22),(5,17)],OUT)
            P([(8,12),(7,5),(9,4),(14,11),(19,11),(24,4),(26,5),(26,12),(27,17),(24,21),(19,23),(12,23),(8,21),(6,17)],skin)
            P([(8,6),(10,7),(12,10),(9,11)],'#d79ca2');P([(24,6),(22,8),(21,10),(25,11)],'#d79ca2')
            P([(9,12),(14,11),(16,13),(19,11),(24,12),(24,15),(9,15)],hi)
            if not back:
                P([(8,18),(13,17),(16,19),(20,17),(24,18),(23,21),(19,23),(12,23),(9,21)],hi)
                B((11,15,12,17),OUT);B((20,15,21,17),OUT);B((15,18,17,19),'#b86e80')
                B((9,19,10,19),'#d9a2a3');B((22,19,23,19),'#d9a2a3');B((16,20,16,21),ss)
            else:B((12,18,19,21),ss)
        # Small gold crown with pink flower and leaves.
        P([(10,8),(10,5),(13,6),(15,3),(17,6),(20,4),(22,8),(21,11),(11,11)],OUT)
        P([(11,8),(11,6),(13,7),(15,4),(17,7),(20,5),(21,8),(20,10),(12,10)],gold)
        B((14,8,18,9),'#f7ebb0');B((15,8,16,8),'#d8758b')
        P([(20,7),(23,5),(25,6),(25,9),(22,10),(20,9)],'#683b56')
        B((22,6,23,9),'#e6a0ad');B((21,7,24,8),'#e6a0ad');B((22,7,23,8),'#f6db9c')
    return im

for name,palette in styles.items():
    sheet=Image.new('RGBA',(256,384))
    for row,direction in enumerate(['south','east','west','north']):
        for col,pose in enumerate(range(4)):
            frame=sprite(name,palette,direction,pose).resize((64,96),Image.Resampling.NEAREST)
            sheet.paste(frame,(64*col,96*row))
    sheet.save(R/(name+'.png'),optimize=True)
    sheet.crop((0,0,64,96)).save(R/(name+'-preview.png'),optimize=True)
print('Generated',len(styles),'original premium sprites, 16 frames each.')
