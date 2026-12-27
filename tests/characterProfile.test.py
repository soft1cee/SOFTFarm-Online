"""Pixel invariants for original basic outfits + redesigned premium profiles."""
from pathlib import Path
from PIL import Image,ImageChops
import hashlib
R=Path(__file__).resolve().parents[1]/'public/assets/characters'
# Original front/back frame pixel hashes for the four premium sprites.
PREMIUM_HASHES={
'owner-moonfox':['8c28138cebacc64747682dfc110973e9b6bfa608c434a162a3fe176dffced4d4', 'fd4d2ba5ffb92d1b1c993a196dad3765e628afa5aa713c4fd276cd53c370cc8b'],
'owner-mushroom':['a4c6ab93fdb7f7fa9f3860a95d8fddb686831ef321dd6d6e9bb772f40737d1c7', '2e348156636c92cd03c37930697ed338acaf1edc15229deebbcffd568ea7acc1'],
'owner-starlight':['2ed29aac774f1c00af580280efeb795daa2d9e9d9445ed18c77594eaf047155b', 'a6c9adddbfd585f3305f42d3a50ad6aa9dd0dc956e1b82ba08487444d9020a0b'],
'owner-catroyal':['4056168f8c39f841da60db23cbaf5c498e1df1bb8fe0cbf962a6fac2c114c5f7', '4443e6583eb4f287a9a45a8b948501519f5a8a87debd08ab67996fd51d63afa0'],
}
for n,h in PREMIUM_HASHES.items():
 im=Image.open(R/(n+'.png')).convert('RGBA')
 assert im.size==(256,384)
 for row,expected in zip([0,3],h):
  assert hashlib.sha256(im.crop((0,row*96,256,(row+1)*96)).tobytes()).hexdigest()==expected
 for pose in range(4):
  east=im.crop((pose*64,96,(pose+1)*64,192))
  west=im.crop((pose*64,192,(pose+1)*64,288))
  assert east.transpose(Image.Transpose.FLIP_LEFT_RIGHT).tobytes()==west.tobytes()
for n in ['farmer','gardener-woman','owner-man','owner-woman']:
 im=Image.open(R/(n+'.png')).convert('RGBA')
 assert im.size==(96,192)
 frames=[]
 for row in range(4):
  for pose in range(3):
   fr=im.crop((pose*32,row*48,(pose+1)*32,(row+1)*48));a=fr.getchannel('A')
   assert set(a.getdata())=={0,255}
   assert a.getbbox()[3]==47,(n,row,pose,a.getbbox())
   frames.append(fr.tobytes())
 assert len(set(frames))==12,n
 for pose in range(3):
  east=im.crop((pose*32,48,(pose+1)*32,96));west=im.crop((pose*32,96,(pose+1)*32,144))
  assert east.transpose(Image.Transpose.FLIP_LEFT_RIGHT).tobytes()==west.tobytes()
print('PASS: all four basic 3x4 layouts, anchors, unique poses, mirror profiles; premium front/back preserved')
