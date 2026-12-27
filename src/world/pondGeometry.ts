// The same constants and ellipse are used by the fishing RPC migration.
export const POND={x:1184,y:792,rx:180,ry:432,bridgeLeft:976,bridgeRight:1392,bridgeTop:800,bridgeBottom:864};
export const pondDistance=(x:number,y:number)=>((x-POND.x)/POND.rx)**2+((y-POND.y)/POND.ry)**2;
export function bridgeDeck(x:number,y:number){return x>=POND.bridgeLeft&&x<=POND.bridgeRight&&y>=POND.bridgeTop&&y<=POND.bridgeBottom;}
export function fishingSpot(x:number,y:number){
  const d=pondDistance(x,y);
  return (d>=1.03&&d<=1.36)||(d<=1&&x>=1004&&x<=1364&&y>=814&&y<=862);
}
export function pondBanks(){
  const rows:{x:number;y:number;width:number;height:number}[]=[];
  for(let y=POND.y-POND.ry;y<POND.y+POND.ry;y+=4){
    if(y>=POND.bridgeTop&&y<POND.bridgeBottom)continue;
    const half=Math.floor(POND.rx*Math.sqrt(1-((y+2-POND.y)/POND.ry)**2));
    if(half>0)rows.push({x:POND.x-half,y,width:half*2,height:4});
  }
  return rows;
}
export function pondWater(x:number,y:number){return pondDistance(x,y)<1&&!bridgeDeck(x,y);}
