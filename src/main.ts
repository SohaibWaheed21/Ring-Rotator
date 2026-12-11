// Entry point: builds the long-lived pieces (scene, HUD, platform, save), hands them to Game,
// and opens the main menu. `?level=N` skips the menu and jumps to level N (handy for testing).
// Only original levels come in, through the registry; fixtures never do (gameplan 7.5).
import './ui/ui.css';
import { GAME_TITLE } from './config';
import { SceneManager } from './render/SceneManager';
import { Hud } from './ui/Hud';
import { LocalAdapter } from './platform/LocalAdapter';
import type { PlatformAdapter } from './platform/PlatformAdapter';
import { Game } from './game/Game';
import { LEVELS } from './levels/registry';
import { SaveManager } from './storage/SaveManager';

document.title = GAME_TITLE;
// No 3D (WebGL) in this browser: say so on the loading screen instead of failing silently.
const gl = document.createElement('canvas'); // a spare canvas: probing the game's own would fix its context settings
if (!gl.getContext('webgl2') && !gl.getContext('webgl')) {
  document.querySelector('#boot .bar')!.outerHTML = "<p style=\"max-width:300px;margin:0;text-align:center;font-size:16px\">Sorry, this browser can't run the game: it needs WebGL. Try turning on hardware acceleration, or another browser.</p>";
  throw new Error('WebGL unavailable');
}
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const view = new SceneManager(canvas);
// Phones: holding a ring must never select the page (it turned blue on iPhones) or open a menu. CSS alone
// does not stop iOS, nor did blocking touches on the canvas only. Block every touch except on the HTML
// layer's buttons and panels (#ui only receives touches where it opts in), which need their clicks;
// drags still arrive as pointer events.
document.addEventListener('touchstart', (e) => { if (!(e.target as Element).closest?.('#ui')) e.preventDefault(); }, { passive: false });
document.addEventListener('selectstart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
// Chrome on iOS still starts a selection on a long press; drop it the moment it appears.
document.addEventListener('selectionchange', () => { const s = getSelection(); if (s?.rangeCount) s.removeAllRanges(); });

// The site this build is for: `npm run build:itch` builds with --mode itch. A new site (e.g. CrazyGames) gets its
// own adapter and a line here, plus a build:<site> script; dev and a plain build use the local one.
const ADAPTERS: Record<string, () => PlatformAdapter> = { itch: () => new LocalAdapter() };
const platform = (ADAPTERS[import.meta.env.MODE] ?? (() => new LocalAdapter()))();
platform.initialize().then(() => {
  const game = new Game(view, new Hud(document.querySelector<HTMLElement>('#ui')!, document.querySelector<HTMLElement>('.frame')!), platform, LEVELS, new SaveManager());
  const asked = Number(new URLSearchParams(location.search).get('level'));
  if (Number.isInteger(asked) && asked >= 1 && asked <= LEVELS.length) game.start(asked - 1); // straight in, no menu
  else game.showMenu();
  view.start();
  const boot = document.getElementById('boot')!; // the loading screen (index.html): fade it out, then drop it
  boot.classList.add('done');
  setTimeout(() => boot.remove(), 450);
});

if (import.meta.env.DEV) {
  // Dev-only FPS and audio readout (removed from production builds).
  const fps = document.body.appendChild(document.createElement('div'));
  fps.style.cssText = 'position:fixed;bottom:8px;left:8px;color:#8fb;font:12px monospace;pointer-events:none';
  let touched = '-'; // where the last touch landed and what got selected (to chase the iPhone long-press selection)
  document.addEventListener('touchstart', (e) => { const t = e.target as Element; touched = `${t.tagName.toLowerCase()}${t.className ? '.' + String(t.className).split(' ')[0] : ''}`; }, true);
  const sound = () => (window as unknown as { __sound?: { debug: string; ctx?: AudioContext } }).__sound;
  setInterval(() => (fps.textContent = `${view.engine.getFps().toFixed(0)} fps · audio ${sound()?.ctx?.state ?? 'none'} · ${sound()?.debug} · touch ${touched} · sel ${String(getSelection()).length}`), 500);
}
