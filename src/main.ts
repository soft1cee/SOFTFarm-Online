import Phaser from 'phaser';
import { FarmScene } from './scenes/FarmScene';
import './style.css';

new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 960, height: 640, backgroundColor: '#8dbd78', pixelArt: true, antialias: false, scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH }, scene: [FarmScene] });
