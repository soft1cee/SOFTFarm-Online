import type { AnimalKind } from '../simulation/management';

/** Original local pixel art. Every right-facing pose shares the old (0,0)
 * livestock anchor; the scene mirrors it without changing any hitbox. */
export const ANIMAL_ART_WIDTH=64,ANIMAL_ART_HEIGHT=48,ANIMAL_ART_ORIGIN_Y=30/48;
export type AnimalPose=0|1|2;
export interface AnimalArtRun{x:number;y:number;w:number;color:number;alpha:number}
type Point=readonly [number,number];
class Pixels{
  private c=new Int32Array(ANIMAL_ART_WIDTH*ANIMAL_ART_HEIGHT).fill(-1);
  private a=new Float32Array(ANIMAL_ART_WIDTH*ANIMAL_ART_HEIGHT);
  pixel(x:number,y:number,color:number,alpha=1){
    x=Math.round(x)+32;y=Math.round(y)+30;
    if(x<0||x>=ANIMAL_ART_WIDTH||y<0||y>=ANIMAL_ART_HEIGHT)return;
    const i=y*ANIMAL_ART_WIDTH+x;this.c[i]=color;this.a[i]=alpha;
  }
  box(x:number,y:number,w:number,h:number,c:number,a=1){for(let j=0;j<h;j++)for(let i=0;i<w;i++)this.pixel(x+i,y+j,c,a);}
  oval(x:number,y:number,rx:number,ry:number,c:number,a=1){
    for(let j=Math.floor(y-ry);j<=Math.ceil(y+ry);j++)for(let i=Math.floor(x-rx);i<=Math.ceil(x+rx);i++)
      if(((i-x)/rx)**2+((j-y)/ry)**2<=1)this.pixel(i,j,c,a);
  }
  poly(points:readonly Point[],c:number){
    const minX=Math.floor(Math.min(...points.map(p=>p[0]))),maxX=Math.ceil(Math.max(...points.map(p=>p[0])));
    const minY=Math.floor(Math.min(...points.map(p=>p[1]))),maxY=Math.ceil(Math.max(...points.map(p=>p[1])));
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      let inside=false;
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const a=points[i]!,b=points[j]!;
        if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
      }
      if(inside)this.pixel(x,y,c);
    }
  }
  line(a:Point,b:Point,c:number,w=1){const n=Math.max(1,Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))));for(let i=0;i<=n;i++){const x=Math.round(a[0]+(b[0]-a[0])*i/n),y=Math.round(a[1]+(b[1]-a[1])*i/n);this.box(x-Math.floor(w/2),y-Math.floor(w/2),w,w,c);}}
  runs():AnimalArtRun[]{
    const out:AnimalArtRun[]=[];
    for(let y=0;y<ANIMAL_ART_HEIGHT;y++)for(let x=0;x<ANIMAL_ART_WIDTH;){
      const i=y*ANIMAL_ART_WIDTH+x,c=this.c[i]!,a=this.a[i]!;
      if(c<0){x++;continue;}
      let w=1;while(x+w<ANIMAL_ART_WIDTH&&this.c[i+w]===c&&this.a[i+w]===a)w++;
      out.push({x,y,w,color:c,alpha:a});x+=w;
    }
    return out;
  }
}
const shadow=0x30402d;
function eye(p:Pixels,x:number,y:number){p.box(x,y,2,3,0x372c27);p.pixel(x,y,0xffffe5);}
function leg(p:Pixels,x:number,y:number,foot:number,step:number,width:number,ink:number,body:number,hoof:number){
  p.line([x,y],[x+step,foot-2],ink,width+2);
  p.line([x,y+1],[x+step,foot-3],body,width);
  p.box(x+step-2,foot-2,width+3,3,hoof);
}
const gait=(pose:AnimalPose)=>pose===1?3:pose===2?-3:0;
function chicken(p:Pixels,pose:AnimalPose){
  const ink=0x765337,brown=0x9d6b46,shade=0xd6b47b,cream=0xf6e3b3,light=0xfff2ce,red=0xc94739,redHi=0xe66b48;
  const step=gait(pose);
  p.oval(0,13,22,5,shadow,.22);
  for(const [x,s] of [[-5,-step],[5,step]]){p.line([x,5],[x+s,13],ink,3);p.line([x,7],[x+s,13],0xd9964e,1);p.box(x+s-2,13,6,2,0xbc793d);p.pixel(x+s+4,13,0xe9b862);}
  // Fanned tail with individually shaded feathers.
  p.poly([[-9,2],[-23,-4],[-27,-16],[-19,-13],[-20,-20],[-12,-15],[-10,-20],[-5,-12],[-4,-3]],ink);
  p.poly([[-9,0],[-21,-5],[-24,-14],[-17,-10],[-17,-17],[-11,-12],[-9,-17],[-6,-10]],0xdcc18a);
  p.line([-18,-12],[-9,-2],light,2);p.line([-12,-13],[-6,-1],shade,2);p.pixel(-22,-13,light);
  // Plump breast and folded wing are slightly asymmetric, not a generic circle.
  p.oval(-3,-1,16,12,ink);
  p.oval(-3,-2,15,10,cream);
  p.oval(-4,1,12,8,shade);
  p.oval(-4,-3,12,8,cream);
  p.oval(-7,-5,9,5,light);
  p.poly([[-13,-4],[-4,-8],[6,-4],[3,4],[-4,7],[-12,3]],brown);
  p.poly([[-11,-3],[-4,-6],[4,-3],[1,3],[-5,5],[-10,2]],0xe4cb91);
  p.line([-10,-2],[-3,-3],light,2);p.line([-6,2],[1,0],shade,2);
  p.oval(9,-8,8,12,ink);p.oval(9,-8,7,11,cream);p.oval(13,-14,9,8,ink);p.oval(13,-15,8,7,light);
  p.poly([[6,-20],[6,-24],[9,-25],[12,-22],[13,-26],[17,-25],[18,-21],[21,-23],[23,-20],[20,-17]],ink);
  p.poly([[7,-21],[8,-24],[11,-21],[14,-25],[16,-24],[17,-20],[21,-22],[21,-19],[19,-18]],redHi);
  p.oval(20,-8,3,4,red);p.oval(19,-9,2,3,redHi);
  p.poly([[20,-16],[29,-13],[20,-10]],ink);p.poly([[21,-15],[27,-13],[21,-12]],0xe5a545);p.pixel(21,-15,0xffd777);
  eye(p,15,-16);p.pixel(17,-11,0xe8aa75);
}
function pig(p:Pixels,pose:AnimalPose){
  const ink=0x784d4d,deep=0xb87578,shade=0xd59191,pink=0xeab0a7,light=0xf6c6b5,hoof=0x6f4a43;
  const step=gait(pose);
  p.oval(0,14,25,5,shadow,.23);
  leg(p,-12,5,13,-step,3,ink,deep,hoof);leg(p,11,5,13,step,3,ink,deep,hoof);
  // Threaded curled tail.
  p.line([-21,-4],[-26,-7],ink,2);p.line([-26,-7],[-28,-11],ink,2);p.oval(-27,-12,4,4,ink);p.oval(-27,-12,2,2,0xeeb8a8);p.pixel(-28,-14,0xfbe0c8);
  p.poly([[-23,-8],[-17,-13],[0,-15],[12,-12],[20,-6],[20,4],[13,10],[-12,10],[-22,5],[-24,-1]],ink);
  p.poly([[-22,-7],[-16,-12],[0,-13],[12,-11],[18,-6],[18,3],[12,8],[-12,8],[-20,4],[-22,-1]],pink);
  p.oval(-5,4,17,6,shade);p.oval(-7,-4,14,7,pink);p.oval(-9,-8,10,3,light);
  p.line([-17,-5],[-18,1],0xf5c8b9,2);
  p.oval(15,-5,12,11,ink);p.oval(15,-6,11,10,pink);p.oval(16,-10,8,6,light);
  // Floppy asymmetric ears and broad oval snout.
  p.poly([[8,-12],[5,-24],[14,-21],[18,-14]],ink);p.poly([[8,-15],[7,-22],[13,-20],[16,-15]],deep);
  p.poly([[17,-14],[23,-23],[28,-19],[24,-11]],ink);p.poly([[19,-14],[24,-21],[26,-18],[23,-13]],light);p.poly([[22,-16],[24,-20],[25,-17]],deep);
  p.oval(24,-2,7,6,ink);p.oval(24,-2,6,5,0xefb8a9);p.oval(23,-4,4,2,0xffd9c7);p.box(21,-3,2,2,ink);p.box(26,-3,2,2,ink);
  eye(p,15,-9);p.oval(13,-3,3,2,0xd78685);
  leg(p,-15,5,16,step,4,ink,shade,hoof);leg(p,10,5,16,-step,4,ink,pink,hoof);
}
function cow(p:Pixels,pose:AnimalPose){
  const ink=0x544538,deep=0x7d6e58,shade=0xd5c5a7,cream=0xeee4c9,white=0xfff0d6,patch=0x64534b,patchHi=0x827064,hoof=0x4b4036;
  const step=gait(pose);
  p.oval(0,14,28,5,shadow,.24);
  leg(p,-16,4,13,-step,3,ink,deep,hoof);leg(p,8,4,13,step,3,ink,deep,hoof);
  // Tail with darker tassel, four hooves, soft udder below barrel.
  p.line([-24,-8],[-28,-3],ink,2);p.line([-28,-3],[-27,5],ink,2);p.oval(-27,6,2,4,patch);
  p.oval(-4,8,9,5,ink);p.oval(-4,8,8,4,0xe6a59b);p.box(-9,10,2,3,0xb77472);p.box(0,10,2,3,0xb77472);
  p.poly([[-24,-11],[-19,-16],[5,-16],[17,-12],[21,-4],[19,6],[12,10],[-15,9],[-23,5],[-26,-3]],ink);
  p.poly([[-23,-10],[-18,-14],[5,-14],[16,-11],[19,-4],[17,5],[12,8],[-15,7],[-22,4],[-24,-3]],cream);
  p.oval(-4,4,18,5,shade);p.line([-17,-12],[4,-12],white,2);
  // Holstein-inspired irregular cocoa-colored patches, retaining warm farm palette.
  p.poly([[-22,-9],[-13,-13],[-6,-10],[-7,-5],[-12,-3],[-12,3],[-18,6],[-23,2]],patch);
  p.poly([[-21,-8],[-13,-11],[-8,-9],[-9,-6],[-15,-5],[-15,2],[-20,3]],patchHi);
  p.poly([[1,-14],[10,-14],[15,-10],[13,-4],[6,-4],[3,1],[-1,-2],[0,-7]],patch);p.line([4,-12],[9,-12],patchHi,2);
  // Sturdy neck/head, subtle ears, ivory horns and friendly muzzle.
  p.oval(17,-7,12,12,ink);p.oval(17,-8,11,10,cream);
  p.poly([[10,-14],[4,-23],[8,-25],[15,-19],[15,-15]],ink);p.poly([[10,-16],[6,-23],[8,-23],[13,-18]],0xd9b781);
  p.poly([[19,-17],[20,-26],[23,-27],[26,-21],[25,-16]],ink);p.poly([[21,-18],[22,-25],[24,-22],[24,-17]],white);
  p.poly([[9,-12],[0,-18],[1,-12],[7,-8],[12,-9]],ink);p.poly([[8,-11],[3,-15],[3,-13],[8,-10]],0xb88675);
  p.poly([[22,-11],[30,-16],[30,-10],[25,-6]],ink);p.poly([[24,-10],[28,-13],[28,-10],[25,-8]],0xb88675);
  p.oval(17,-10,8,8,white);p.poly([[12,-18],[17,-17],[18,-11],[14,-6],[10,-10]],patch);
  p.oval(23,-2,8,6,ink);p.oval(23,-2,7,5,0xd8a69a);p.oval(22,-4,5,2,0xedc2ac);p.box(20,-3,2,2,ink);p.box(26,-3,2,2,ink);
  eye(p,19,-12);
  p.line([10,-5],[10,4],0x9f472f,3);p.box(10,2,4,2,0xc85837);p.oval(12,6,3,3,0xa86b2b);p.oval(12,5,2,2,0xf5cc63);p.pixel(12,8,ink);
  leg(p,-15,6,16,step,4,ink,shade,hoof);leg(p,9,6,16,-step,4,ink,cream,hoof);
}
const cache=new Map<string,readonly AnimalArtRun[]>();
const keys:Record<AnimalKind,readonly [string,string,string]>={chicken:['animal-art:chicken:0','animal-art:chicken:1','animal-art:chicken:2'],pig:['animal-art:pig:0','animal-art:pig:1','animal-art:pig:2'],cow:['animal-art:cow:0','animal-art:cow:1','animal-art:cow:2']};
export const animalArtKey=(kind:AnimalKind,pose:AnimalPose)=>keys[kind][pose];
export function animalArtwork(kind:AnimalKind,pose:AnimalPose):readonly AnimalArtRun[]{
  const key=animalArtKey(kind,pose),existing=cache.get(key);if(existing)return existing;
  const p=new Pixels();({chicken,pig,cow}[kind])(p,pose);
  const runs=p.runs();cache.set(key,runs);return runs;
}
