"""Asset invariant regression for premium character sprites, with Pillow."""
from pathlib import Path
from PIL import Image,ImageChops
R=Path(__file__).resolve().parents[1]/'public/assets/characters'
for name in ['owner-moonfox','owner-mushroom','owner-starlight','owner-catroyal']:
    sheet=Image.open(R/(name+'.png')).convert('RGBA')
    preview=Image.open(R/(name+'-preview.png')).convert('RGBA')
    assert sheet.size==(256,384) and preview.size==(64,96)
    assert sheet.crop((0,0,64,96)).tobytes()==preview.tobytes()
    full=[]
    for row in range(4):
        frames=[]
        for col in range(4):
            img=sheet.crop((64*col,96*row,64*(col+1),96*(row+1)))
            a=img.getchannel('A');bbox=a.getbbox()
            assert set(a.getdata())=={0,255},(name,row,col,'hard alpha only')
            assert bbox and bbox[3]==92,(name,row,col,bbox,'stable foot baseline')
            assert bbox[0]>=0 and bbox[2]<=64 and bbox[1]>=0,(name,row,col,bbox)
            frames.append(img.tobytes());full.append(img.tobytes())
        assert len(set(frames))==4,(name,row,'each pose unique')
    assert len(set(full))==16,(name,'all directional poses unique')
print('PASS: pixel transparency, stable foot anchors, all 16 distinct poses, exact idle previews')
