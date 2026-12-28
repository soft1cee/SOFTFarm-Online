import {FASHION_EFFECTS,GACHA_FASHION_ART,isGachaFashion} from '../simulation/fashionEffects';
/** Tiny original previews matching the existing procedural fashion silhouettes and palettes. */
export function grantFashionPreview(id:string,fallback:string):string{
  if(isGachaFashion(id)){
    const category=FASHION_EFFECTS[id].category;
    const viewport=category==='head'?'-26 -30 52 42':category==='back'?'-48 -36 96 68':
      ['farm-fashion-clover-charm','farm-fashion-tiny-lantern','farm-fashion-floating-bee','farm-fashion-mini-duck','farm-fashion-daisy-charm'].includes(id)?'5 -28 38 52':id==='farm-fashion-rain-cloud'?'-25 -22 50 48':'-42 -32 84 64';
    const body=GACHA_FASHION_ART[id].map(m=>{
      const color='#'+m.c.toString(16).padStart(6,'0');
      if(m.kind==='rect')return `<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" fill="${color}"/>`;
      if(m.kind==='ellipse')return `<ellipse cx="${m.x}" cy="${m.y}" rx="${m.w/2}" ry="${m.h/2}" fill="${color}"/>`;
      return `<polygon points="${m.points.map(([x,y])=>x+','+y).join(' ')}" fill="${color}"/>`;
    }).join('');
    return `<svg class="item-art grant-fashion-art" viewBox="${viewport}" aria-hidden="true" shape-rendering="crispEdges">${body}</svg>`;
  }
  const svg=(body:string)=>'<svg class="item-art grant-fashion-art" viewBox="0 0 36 36" aria-hidden="true" shape-rendering="geometricPrecision">'+body+'</svg>';
  const wings=(dark:string,base:string,light:string,extra='')=>{
    const half='<path d="M17 20 12 16 4 8 2 4 2 14 5 21 10 26 15 27 17 23Z" fill="'+dark+'"/><path d="M15 20 10 15 4 8 4 14 7 21 11 24 15 25Z" fill="'+base+'"/><path d="M5 12 13 20 14 23 9 20Z M6 17 11 22 9 23Z" fill="'+light+'"/>';
    return svg(half+'<g transform="translate(36 0) scale(-1 1)">'+half+'</g>'+extra);
  };
  if(id==='wing01')return wings('#263d6c','#96c6e4','#effaff');
  if(id==='wing02')return wings('#12254e','#24bbe0','#94ffee','<path d="M4 27h2v5H4z M2 29h6v1H2z M29 2h2v6h-2z M27 4h6v2h-6z" fill="#aaffee"/>');
  if(id==='sakura-wings'){
    const half='<path d="M18 20 11 8 5 5 2 8 4 15 1 18 3 24 9 25 8 28 12 31 17 28Z" fill="#69334d"/><path d="M16 21 10 10 5 7 4 9 6 15 13 21 5 17 3 19 5 22 13 24 10 27 12 29 16 26Z" fill="#f48cae"/><path d="M6 9 9 10 13 17 11 16Z M5 19 8 20 11 22 6 21Z" fill="#ffebdc"/>';
    return svg(half+'<g transform="translate(36 0) scale(-1 1)">'+half+'</g><rect x="17" y="19" width="2" height="3" fill="#ffd892"/>');
  }
  if(id==='firefly-aura')return svg('<ellipse cx="18" cy="18" rx="13" ry="10" fill="none" stroke="#d5953c" stroke-opacity=".45" stroke-width="2"/>'+[[7,12],[15,7],[25,10],[31,18],[23,27],[12,29],[4,21]].map(([x,y])=>'<path d="M'+x+' '+(y-3)+'l3 3-3 3-3-3Z" fill="#ffad36" opacity=".75"/><path d="M'+x+' '+(y-2)+'v4m-2-2h4" stroke="#fff0ad" stroke-width="1.4"/>').join(''));
  if(id==='star-halo')return svg('<path d="M5 14 10 20 18 8 26 20 31 14 29 26 7 26Z" fill="#754726"/><path d="M7 16 11 21 18 11 25 21 29 16 27 24 9 24Z" fill="#eeb65a"/><path d="M18 15l3 4-3 4-3-4Z" fill="#fff0b0"/><path d="M10 4v6m-3-3h6M29 5v6m-3-3h6M18 29v5m-2.5-2.5h5" stroke="#ffdf83" stroke-width="1.8"/>');
  return fallback;
}
