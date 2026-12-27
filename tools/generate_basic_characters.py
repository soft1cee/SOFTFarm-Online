"""Original four SOFTFarm outfits, lovingly redrawn from the shipped pixel
art identities. Existing 32x48 frame, 3 columns (idle/walk A/walk B), four
directions and y=46 ground pixel stay unchanged. Pillow, no external art."""
from pathlib import Path
from PIL import Image,ImageDraw
R=Path(__file__).resolve().parents[1]/'public/assets/characters'
ink='#49362e';hair='#694437';hairlight='#97634d';skin='#efbd88';skinshade='#cb8f66';skinhi='#ffe0b1'
hatdark='#a56b3f';hatmid='#dca451';hatlight='#f5d582';hathi='#ffe8a2';belt='#d9a75a'
PALS={
 'farmer':('#b34f41','#d97457','#8e4439','#436c80','#315568',False,False),
 'gardener-woman':('#4e967b','#78b59a','#34745e','#436c80','#315568',True,False),
 'owner-man':('#244b62','#39778a','#193849','#31465b','#252f45',False,True),
 'owner-woman':('#843a71','#a95b93','#602e59','#5c355f','#432948',True,True)
}
def sprite(name,p,face,pose):
 if face=='west':return sprite(name,p,'east',pose).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
 body,light,shade,pants,pantshade,woman,owner=p
 im=Image.new('RGBA',(32,48));d=ImageDraw.Draw(im);h=-1 if pose else 0
 side=face=='east';back=face=='north'
 def P(points,c):d.polygon([(x,y+h) for x,y in points],fill=c)
 def B(b,c):d.rectangle((b[0],b[1]+h,b[2],b[3]+h),fill=c)
 # Hair behind face, distinctive shoulder-length female hair.
 if woman:
  if side:
   P([(10,13),(19,12),(21,17),(20,26),(18,29),(10,29),(8,26),(9,19)],ink)
   P([(11,14),(18,13),(20,17),(19,25),(17,27),(10,28),(9,25),(10,19)],hair)
   B((10,19,11,25),hairlight)
  else:
   P([(8,12),(23,12),(24,16),(25,29),(21,31),(10,31),(7,28),(7,17)],ink)
   P([(9,13),(22,13),(23,17),(24,28),(21,30),(11,30),(8,27),(8,17)],hair)
   B((9,17,10,26),hairlight);B((22,18,23,26),hairlight)
 # Feet retain original foot anchor; travel is 2-3px across stride.
 stride=(3 if pose==1 else -3 if pose==2 else 0)
 def leg(x,lift,far=False):
  y=46-lift
  d.polygon([(x,34+h),(x+5,34+h),(x+5,y-4),(x+6,y-4),(x+6,y),(x-1,y),(x-1,y-4)],fill=ink)
  d.rectangle((x,35+h,x+4,y-5),fill=pantshade if far else pants)
  d.rectangle((x+1,36+h,x+1,y-5),fill=pants if far else '#728d93' if not owner else '#526174')
  d.rectangle((x,y-3,x+5,y-1),fill='#79503b')
  d.rectangle((x+1,y-3,x+4,y-3),fill='#ad7951')
  d.rectangle((x,y,x+6,y),fill='#513c31')
 if side:
  leg(13-stride,1 if pose==1 else 0,True)
  swing=-2 if pose==1 else 2 if pose==2 else 0
  P([(12,24),(16,24),(16-swing,29),(17-swing,33),(14-swing,34),(12-swing,30)],ink)
  P([(13,25),(15,25),(15-swing,29),(16-swing,32),(14-swing,33),(13-swing,30)],shade)
  # True narrow torso in side view. Near shoulder drawn once.
  P([(13,22),(19,22),(21,26),(20,34),(18,37),(12,37),(10,34),(10,26)],ink)
  P([(14,23),(18,23),(20,26),(19,34),(17,36),(13,36),(11,33),(11,26)],body)
  B((11,27,12,32),shade);B((18,26,19,31),light)
  B((12,34,19,35),belt);B((17,34,18,35),hathi)
  if owner:
   P([(14,23),(15,26),(19,27),(19,29),(16,29),(13,25)],'#e0a950')
   B((17,28,19,30),'#ffe8a2');B((18,29,18,29),'#f6cf6d')
  else:
   B((15,26,17,26),light);B((16,28,18,30),shade);B((16,28,17,28),light)
  leg(14+stride,1 if pose==2 else 0,False)
  P([(14,24),(18,24),(18+swing,30),(19+swing,33),(17+swing,36),(14+swing,35),(13+swing,31)],ink)
  P([(15,25),(17,25),(17+swing,30),(18+swing,32),(16+swing,34),(14+swing,31)],light)
  B((15+swing,32,17+swing,33),shade);B((15+swing,34,17+swing,35),skin)
  # side face: one eye, short nose, shaded jaw. Same straw hat.
  P([(11,11),(20,11),(23,15),(23,18),(25,19),(23,21),(22,23),(14,24),(10,20),(9,15)],ink)
  P([(12,12),(19,12),(22,15),(22,18),(24,19),(22,20),(21,22),(14,23),(11,20),(10,15)],skin)
  B((12,15,13,19),hair);B((11,12,13,15),hairlight);B((20,16,21,17),ink)
  B((20,15,21,15),hair);B((22,19,23,19),skinshade);B((17,21,21,22),skinshade)
  B((18,18,19,18),skinhi)
  # crown and brim are proportioned to the thinner profile.
  P([(8,12),(9,8),(12,8),(12,4),(14,3),(20,3),(22,5),(23,8),(25,9),(26,13),(23,14),(8,14)],ink)
  P([(9,12),(10,9),(13,9),(13,5),(15,4),(20,4),(21,6),(22,9),(25,10),(25,12),(23,13),(9,13)],hatmid)
  B((14,5,20,7),hathi);B((13,8,21,9),hatlight);B((13,9,22,10),hatdark)
  B((9,11,25,12),hatlight);B((10,11,16,11),hathi);B((18,12,24,12),hatmid)
 else:
  # Front/back retain the broad face and original outfit blocks.
  stride=1 if pose==1 else -1 if pose==2 else 0
  leg(10-stride,1 if pose==2 else 0);leg(17+stride,1 if pose==1 else 0)
  P([(11,22),(20,22),(24,26),(23,34),(21,38),(10,38),(8,34),(8,26)],ink)
  P([(12,23),(19,23),(23,26),(22,34),(20,37),(11,37),(9,33),(9,26)],body)
  B((10,27,11,32),shade);B((20,27,21,32),light);B((11,34,21,35),belt);B((14,34,17,35),hathi)
  if owner:
   # Same prominent gold chain as the original owner uniform, now stitched.
   if not back:
    P([(10,24),(12,25),(13,29),(16,31),(19,29),(21,25),(23,24),(22,28),(20,31),(16,34),(12,31),(10,28)],'#f2be5b')
    B((14,30,18,33),'#f6d27d');B((15,30,17,32),hathi);B((16,32,16,33),'#b57b42')
   else:
    B((12,25,20,27),shade);B((13,25,19,25),light);B((14,29,18,31),shade)
  else:
   B((14,25,17,26),light);B((17,28,20,30),shade);B((17,28,20,28),light)
   if back:B((11,25,20,27),shade);B((12,25,19,25),light)
  def arm(x,dx):
   P([(x,24),(x+4,24),(x+4+dx,31),(x+3+dx,34),(x+dx,34),(x-1+dx,31)],ink)
   P([(x+1,25),(x+3,25),(x+3+dx,30),(x+dx,32),(x+dx,30)],light)
   B((x+dx,31,x+2+dx,32),shade);B((x+dx,33,x+2+dx,34),skin)
  arm(6,-stride);arm(22,stride)
  P([(9,12),(23,12),(25,17),(24,21),(22,24),(11,24),(8,21),(7,17)],ink)
  if back:
   P([(10,13),(22,13),(24,17),(23,21),(21,23),(12,23),(9,21),(8,17)],hair)
   B((10,15,12,20),hairlight);B((13,14,21,16),hairlight);B((13,21,21,22),'#7e4e3e')
  else:
   P([(10,13),(22,13),(24,17),(23,21),(21,23),(12,23),(9,21),(8,17)],skin)
   B((9,14,11,18),hair);B((21,14,23,18),hair)
   B((12,15,13,15),hair);B((19,15,20,15),hair)
   B((12,17,13,18),ink);B((19,17,20,18),ink)
   B((14,20,18,20),skinshade);B((13,21,19,21),skinhi)
   if woman:
    B((10,19,11,19),'#d98c78');B((21,19,22,19),'#d98c78')
  if woman:
   # The longer original hairstyle remains visible over the shoulders,
   # distinguishable from male hair without changing the outfit or palette.
   P([(8,20),(11,21),(11,27),(10,30),(8,29),(7,27)],ink)
   P([(9,21),(10,22),(10,27),(9,29),(8,27)],hair)
   B((9,22,9,26),hairlight)
   P([(22,21),(24,20),(25,27),(24,29),(22,30),(21,27)],ink)
   P([(23,21),(24,22),(24,27),(23,29),(22,27)],hair)
   B((23,22,23,26),hairlight)
  # Straw hat remains the key original silhouette, with fine woven bands.
  P([(7,10),(10,9),(10,6),(12,3),(20,3),(22,6),(22,9),(25,10),(26,13),(24,14),(7,14),(6,12)],ink)
  P([(8,10),(11,9),(11,6),(13,4),(20,4),(21,6),(21,9),(24,10),(25,12),(23,13),(8,13),(7,12)],hatmid)
  B((12,5,20,7),hathi);B((11,8,21,9),hatlight);B((11,9,21,10),hatdark)
  B((7,11,24,12),hatlight);B((9,11,18,11),hathi);B((20,12,24,12),hatmid)
 # Keep foot bottom precisely y=46, while pose bob preserves the outline
 # height and avoids adding any different hitbox or runtime render scale.
 return im
for name,p in PALS.items():
 sheet=Image.new('RGBA',(96,192))
 for row,face in enumerate(['south','east','west','north']):
  for pose in range(3):sheet.paste(sprite(name,p,face,pose),(pose*32,row*48))
 sheet.save(R/(name+'.png'),optimize=True)
print('Redrew',len(PALS),'original characters, retaining IDs and 12 sprite slots.')
