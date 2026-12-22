import Phaser from 'phaser';
import { FarmScene } from './scenes/FarmScene';

let game: Phaser.Game | null = null;

export function startGame():void {
  if (game) return;
  game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: window.innerWidth, height: window.innerHeight, backgroundColor: '#25452e', pixelArt: true, antialias: false, scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH }, scene: [FarmScene] });
}

export function stopGame():void {
  game?.destroy(true);
  game = null;
}
