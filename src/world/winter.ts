import type Phaser from 'phaser';
import { MAP_HEIGHT, MAP_WIDTH, MAP_VISUAL_TOP, MAP_VISUAL_HEIGHT } from './topDown';

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function winterPhase(now: number) {
  const seconds = (now % 1_800_000) / 1000;
  if (seconds >= 300) return null;
  return {
    seconds,
    snow: smooth(seconds / 9) * smooth((300 - seconds) / 65),
    cover: smooth(seconds / 190) * smooth((300 - seconds) / 90),
  };
}

function snowfield(scene: Phaser.Scene) {
  const key = 'winter-ground';
  if (!scene.textures.exists(key)) {
    const w = MAP_WIDTH / 2, h = MAP_VISUAL_HEIGHT / 2;
    const texture = scene.textures.createCanvas(key, w, h)!;
    const ctx = texture.context;
    let seed = 37;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    ctx.fillStyle = '#e5f6ff66';
    ctx.fillRect(0, 0, w, h);
    // Overlapping drifts with a finer broken crust.
    for (const size of [32, 9, 2]) {
      ctx.fillStyle = size === 2 ? '#ffffff95' : '#f7fcff47';
      for (let i = 0; i < 54000 / size; i++) {
        ctx.beginPath();
        ctx.ellipse(Math.floor(random()*w), Math.floor(random()*h),
          size*(0.5+random()), size*(0.25+random()/2), -0.23, 0, Math.PI*2);
        ctx.fill();
      }
    }
    texture.refresh();
  }
  return scene.add.image(0,MAP_VISUAL_TOP,key).setOrigin(0).setDisplaySize(MAP_WIDTH,MAP_VISUAL_HEIGHT).setDepth(-0.5);
}

export function winter(scene: Phaser.Scene) {
  let ground: Phaser.GameObjects.Image | undefined;
  const layer = document.createElement('canvas');
  layer.style.pointerEvents = 'none';
  layer.setAttribute('aria-hidden','true');
  const ctx = layer.getContext('2d')!;
  const cleanup = () => {
    layer.remove();
    scene.events.off('shutdown', cleanup);
    scene.events.off('destroy', cleanup);
  };
  scene.events.once('shutdown', cleanup);
  scene.events.once('destroy', cleanup);
  let last = -Infinity;
  return (now: number) => {
    if (Math.abs(now-last) < 40) return;
    last = now;
    const phase = winterPhase(now);
    if (!phase) {
      if (ground?.visible) ground.setVisible(false);
      if (layer.parentNode) layer.remove();
      return;
    }
    ground ??= snowfield(scene);
    ground.setVisible(true).setAlpha(phase.cover * 0.68);
    const host = scene.game.canvas.parentElement;
    if (!host) return;
    if (!layer.parentNode) host.appendChild(layer);
    const scale = Math.min(1, 1280 / host.clientWidth, 900 / host.clientHeight);
    const w = Math.round(host.clientWidth * scale), h = Math.round(host.clientHeight * scale);
    if (!w || !h) return;
    if (layer.width !== w || layer.height !== h) {
      layer.width = w;
      layer.height = h;
    }
    ctx.clearRect(0,0,w,h);
    ctx.globalAlpha = phase.cover;
    for (let side = 0; side < 4; side++) {
      ctx.save();
      ctx.translate(side===1 || side===2 ? w : 0, side>=2 ? h : 0);
      ctx.rotate(side*Math.PI/2);
      const length = side%2 ? h : w;
      const rim = ctx.createLinearGradient(0,0,0,32);
      rim.addColorStop(0,'#e5f9ffae');
      rim.addColorStop(1,'#cceeff00');
      ctx.fillStyle = rim;
      ctx.fillRect(0,0,length,32);
      ctx.fillStyle = '#ffffff90';
      for (let x=0; x<length; x+=3) {
        const corner = Math.max(0,1-Math.min(x,length-x)/100);
        ctx.fillRect(x,0,3,Math.round((5+18*corner)*(1+Math.sin(x*17))/2));
      }
      ctx.restore();
    }
    ctx.fillStyle = '#fff';
    const t = phase.seconds;
    for (let i=0; i<Math.max(32,w*h/10000); i++) {
      const x = (i*271.7 + t*9 + 15*Math.sin(i+t*0.8)+20) % w;
      const y = (i*157.3 + t*(20+i%23)) % h;
      ctx.globalAlpha = phase.snow*(0.42+0.09*(i%5));
      ctx.beginPath();
      ctx.arc(x,y,0.8+(i%4)*0.42,0,Math.PI*2);
      ctx.fill();
    }
  };
}
