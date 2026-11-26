// Entry point: builds the long-lived pieces (scene, HUD, platform, save), hands them to Game,
// and starts where the player left off. `?level=N` jumps to level N (handy for testing).
// Only original levels come in, through the registry; fixtures never do (gameplan 7.5).
import './ui/ui.css';
import { GAME_TITLE } from './config';
import { SceneManager } from './render/SceneManager';
import { createEnvironment } from './render/Materials';
import { Hud } from './ui/Hud';
import { LocalAdapter } from './platform/LocalAdapter';
import { Game } from './game/Game';
import { LEVELS } from './levels/registry';
import { SaveManager } from './storage/SaveManager';

document.title = GAME_TITLE;
const view = new SceneManager(document.querySelector<HTMLCanvasElement>('#game')!);
createEnvironment(view.scene);

const platform = new LocalAdapter();
platform.initialize().then(() => {
  const game = new Game(view, new Hud(document.querySelector<HTMLElement>('#ui')!), platform, LEVELS, new SaveManager());
  const asked = Number(new URLSearchParams(location.search).get('level'));
  game.start(Number.isInteger(asked) && asked >= 1 && asked <= LEVELS.length ? asked - 1 : game.resumeIndex());
  view.start();
});

if (import.meta.env.DEV) {
  // Dev-only FPS readout (removed from production builds).
  const fps = document.body.appendChild(document.createElement('div'));
  fps.style.cssText = 'position:fixed;bottom:8px;left:8px;color:#8fb;font:12px monospace;pointer-events:none';
  setInterval(() => (fps.textContent = `${view.engine.getFps().toFixed(0)} fps`), 500);
}
