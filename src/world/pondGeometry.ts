// Hand-shaped asymmetrical banks: [y, west shore, east shore] in world coordinates.
export const POND={x:1184,y:792,rx:180,ry:432,bridgeLeft:976,bridgeRight:1392,bridgeTop:800,bridgeBottom:864};
export const POND_ROWS=[[360, 1186, 1186], [376, 1136, 1232], [408, 1082, 1278], [448, 1043, 1300], [488, 1018, 1338], [528, 1036, 1350], [568, 1054, 1358], [608, 1038, 1340], [648, 1008, 1314], [688, 1012, 1306], [728, 1030, 1344], [768, 1038, 1352], [800, 1028, 1348], [864, 1024, 1348], [904, 1006, 1330], [944, 1012, 1314], [984, 1037, 1326], [1024, 1066, 1350], [1064, 1055, 1348], [1104, 1032, 1320], [1144, 1046, 1284], [1184, 1100, 1258], [1210, 1140, 1222], [1224, 1186, 1186]] as const;
const edges=POND_ROWS.flatMap((a,i)=>{
  const b=POND_ROWS[i+1];return b?[[a[1],a[0],b[1],b[0]],[a[2],a[0],b[2],b[0]]]:[];
});
export function pondSpan(y:number):[number,number]|undefined{
  if(y<360||y>1224)return;
  for(let i=1;i<POND_ROWS.length;i++){
    const a=POND_ROWS[i-1]!,b=POND_ROWS[i]!;
    if(y<=b[0]){const t=(y-a[0])/(b[0]-a[0]);return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}
  }
}
export function pondContains(x:number,y:number){
  const span=pondSpan(y);return !!span&&x>=span[0]&&x<=span[1];
}
export function pondShoreDistance(x:number,y:number){
  let best=Infinity;
  for(const [x1,y1,x2,y2] of edges){
    const vx=x2!-x1!,vy=y2!-y1!,t=Math.max(0,Math.min(1,((x-x1!)*vx+(y-y1!)*vy)/(vx*vx+vy*vy)));
    best=Math.min(best,(x-x1!-t*vx)**2+(y-y1!-t*vy)**2);
  }
  return Math.sqrt(best)*(pondContains(x,y)?1:-1);
}
export function bridgeDeck(x:number,y:number){return x>=POND.bridgeLeft&&x<=POND.bridgeRight&&y>=POND.bridgeTop&&y<=POND.bridgeBottom;}
export function fishingSpot(x:number,y:number){
  // The RPC receives rounded world coordinates. Evaluate the same points here.
  x=Math.round(x);y=Math.round(y);
  if(x<950||x>1410||y<310||y>1274)return false;
  if(pondContains(x,y))return y>=814&&y<=862;
  const d=pondShoreDistance(x,y);return d<=-4&&d>=-48;
}
export function pondBanks(){
  const rows:{x:number;y:number;width:number;height:number}[]=[];
  for(let y=360;y<1224;y+=4){
    if(y>=POND.bridgeTop&&y<POND.bridgeBottom)continue;
    const [left,right]=pondSpan(y+2)!;
    rows.push({x:Math.floor(left),y,width:Math.ceil(right)-Math.floor(left),height:4});
  }
  return rows;
}
export function pondWater(x:number,y:number){return pondContains(x,y)&&!bridgeDeck(x,y);}
export function pondCastTarget(x:number,y:number):[number,number]{
  if(bridgeDeck(x,y)&&pondContains(x,y))return [x,y<832?y-75:y+75];
  const yy=Math.max(400,Math.min(1184,y)),span=pondSpan(yy)!;
  return [(span[0]+span[1])/2,yy];
}
