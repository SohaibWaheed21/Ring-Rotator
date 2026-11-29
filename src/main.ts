// Entry point: builds the long-lived pieces (scene, HUD, platform, save), hands them to Game,
// and opens the main menu. `?level=N` skips the menu and jumps to level N (handy for testing).
// Only original levels come in, through the registry; fixtures never do (gameplan 7.5).
import './ui/ui.css';
import { GAME_TITLE } from './config';
import { SceneManager } from './render/SceneManager';
import { Hud } from './ui/Hud';
import { LocalAdapter } from './platform/LocalAdapter';
import { Game } from './game/Game';
import { LEVELS } from './levels/registry';
import { SaveManager } from './storage/SaveManager';

document.title = GAME_TITLE;
const view = new SceneManager(document.querySelector<HTMLCanvasElement>('#game')!);

const platform = new LocalAdapter();
platform.initialize().then(() => {
  const game = new Game(view, new Hud(document.querySelector<HTMLElement>('#ui')!, document.querySelector<HTMLElement>('.frame')!), platform, LEVELS, new SaveManager());
  const asked = Number(new URLSearchParams(location.search).get('level'));
  if (Number.isInteger(asked) && asked >= 1 && asked <= LEVELS.length) game.start(asked - 1); // straight in, no menu
  else game.showMenu();
  view.start();
});

if (import.meta.env.DEV) {
  // Dev-only FPS readout (removed from production builds).
  const fps = document.body.appendChild(document.createElement('div'));
  fps.style.cssText = 'position:fixed;bottom:8px;left:8px;color:#8fb;font:12px monospace;pointer-events:none';
  setInterval(() => (fps.textContent = `${view.engine.getFps().toFixed(0)} fps`), 500);
}
