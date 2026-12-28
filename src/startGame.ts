import Phaser from 'phaser';
import { mountPlayerFeedback, unmountPlayerFeedback } from './ui/playerFeedback';
import { FarmScene } from './scenes/FarmScene';

let game: Phaser.Game | null = null;
let previousCleanup:Promise<void>|undefined;

export async function startGame(stillSignedIn:()=>boolean=()=>true):Promise<boolean> {
  if(previousCleanup)await previousCleanup;
  if(!stillSignedIn())return false;
  if (game) return true;
  game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: window.innerWidth, height: window.innerHeight, backgroundColor: '#25452e', pixelArt: true, antialias: false, scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH }, scene: [FarmScene] });
  mountPlayerFeedback();
  return true;
}

export function stopGame():void {
  unmountPlayerFeedback();
  const previous=game;if(!previous)return;
  game=null;
  const scene=previous.scene.getScene('farm') as FarmScene|undefined;
  const cleanup=new Promise<void>(resolve=>previous.events.once(Phaser.Core.Events.DESTROY,()=>{
    // The scene shutdown starts all leave requests synchronously.
    // Phaser emits DESTROY only after the old game and input are released.
    void (scene?.awaitChannelCleanup()??Promise.resolve()).finally(resolve);
  }));
  previousCleanup=cleanup;void cleanup.finally(()=>{if(previousCleanup===cleanup)previousCleanup=undefined;});
  // Game.destroy alone emits DESTROY, not the scene's SHUTDOWN event.
  // Explicitly stop it first so its registered input/network teardown runs.
  if(scene)previous.scene.stop('farm');
  previous.destroy(true);
}
