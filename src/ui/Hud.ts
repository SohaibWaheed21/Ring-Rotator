// Hud: the HTML layer over the canvas. Main menu (title, play, levels, settings), top bar (level
// select, level name, score, settings, restart), the settings panel, the level select (chapters of ten) and the level-complete overlay. Game calls
// its setters and listens through the on* callbacks. Styles in ui.css, colours from the theme.
import { CHAPTER, themeFor, type Theme } from '../render/palette';
import { GAME_TITLE } from '../config';
import type { Settings } from '../storage/SaveManager';

const COUNT_UP_MS = 600;
const CONFIRM_MS = 3000; // how long "Reset progress" waits for the second tap

/** One tile in the level select. */
export interface LevelTile { title: string; done: boolean; unlocked: boolean; }

export class Hud {
  onRestart = () => {};
  onNext = () => {};
  onLevels = () => {};
  onSelect = (_index: number) => {};
  onPlay = () => {};
  onHome = () => {};
  onSetting = (_key: keyof Settings, _on: boolean) => {};
  onReset = () => {};
  onSettings = () => {};

  private readonly levelEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly finalEl: HTMLElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly levels: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly settings: HTMLElement;
  private shown = 0;  // score currently displayed (counts up towards the target)
  private anim = 0;   // requestAnimationFrame id of the running count-up

  constructor(root: HTMLElement) {
    // Logo: three interlocked open rings, each slowly turning (outline stroke under a colour stroke).
    const ring = (cx: number, cy: number, c: string, s: string, dir = 'normal') =>
      `<g class="spin" style="--c: var(${c}); --s: ${s}; --dir: ${dir}"><circle class="ol" cx="${cx}" cy="${cy}" r="34"/><circle cx="${cx}" cy="${cy}" r="34"/></g>`;
    root.innerHTML = `
      <div class="overlay menu" hidden>
        <div class="title">
          <svg class="logo" viewBox="0 0 200 160" aria-hidden="true">
            ${ring(66, 56, '--c1', '14s')}${ring(134, 56, '--c4', '11s', 'reverse')}${ring(100, 112, '--c3', '17s')}
          </svg>
          <h1>${GAME_TITLE}</h1>
          <button class="play"></button>
          <button class="to-levels">Levels</button>
          <button class="to-settings">Settings</button>
          <p class="progress"></p>
        </div>
      </div>
      <div class="hud">
        <button class="menu" aria-label="Level select">&#9776;</button>
        <span class="level"></span>
        <span class="score">0</span>
        <button class="settings-btn" aria-label="Settings">&#9881;</button>
        <button class="restart" aria-label="Restart level">&#8635;</button>
      </div>
      <div class="overlay complete" hidden>
        <div class="panel">
          <h2>Level complete</h2>
          <p class="final"></p>
          <button class="replay">Replay</button>
          <button class="next">Next</button>
        </div>
      </div>
      <div class="overlay levels" hidden>
        <div class="panel">
          <h2>Levels</h2>
          <div class="chapters"></div>
          <button class="home">Home</button>
          <button class="close">Close</button>
        </div>
      </div>
      <div class="overlay settings" hidden>
        <div class="panel">
          <h2>Settings</h2>
          <div class="switches">
            ${(['sound', 'music', 'vibration'] as const).map((k) => `
            <label class="switch"><span>${k[0].toUpperCase() + k.slice(1)}</span><input type="checkbox" role="switch" name="${k}"><i></i></label>`).join('')}
          </div>
          <button class="reset">Reset progress</button>
          <button class="done">Done</button>
        </div>
      </div>`;
    const $ = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    this.levelEl = $('.level');
    this.scoreEl = $('.score');
    this.overlay = $('.overlay.complete');
    this.finalEl = $('.final');
    $('.restart').onclick = () => this.onRestart();
    $('.replay').onclick = () => this.onRestart();
    this.nextBtn = $('.next') as HTMLButtonElement;
    this.nextBtn.onclick = () => this.onNext();
    this.levels = $('.levels');
    this.menu = $('.menu.overlay');
    $('.hud .menu').onclick = () => this.onLevels();
    $('.to-levels').onclick = () => this.onLevels();
    $('.play').onclick = () => this.onPlay();
    $('.home').onclick = () => { this.levels.hidden = true; this.onHome(); };
    this.settings = $('.settings');
    const closeSettings = () => (this.settings.hidden = true);
    $('.to-settings').onclick = $('.settings-btn').onclick = () => this.onSettings();
    $('.done').onclick = closeSettings;
    this.settings.onclick = (e) => { if (e.target === this.settings) closeSettings(); };
    this.settings.onkeydown = (e) => { if (e.key === 'Escape') closeSettings(); };
    for (const box of this.settings.querySelectorAll<HTMLInputElement>('input')) {
      box.onchange = () => this.onSetting(box.name as keyof Settings, box.checked);
    }
    // Two taps to reset: the first arms the button for a few seconds (no confirm(): portals may block it).
    const reset = $('.reset') as HTMLButtonElement;
    let armed = 0;
    reset.onclick = () => {
      if (armed) {
        clearTimeout(armed);
        armed = 0;
        reset.textContent = 'Progress reset';
        this.onReset();
        return;
      }
      reset.textContent = 'Tap again to reset';
      reset.classList.add('armed');
      armed = window.setTimeout(() => { armed = 0; reset.textContent = 'Reset progress'; reset.classList.remove('armed'); }, CONFIRM_MS);
    };
    this.settingsReset = () => { clearTimeout(armed); armed = 0; reset.textContent = 'Reset progress'; reset.classList.remove('armed'); };
    $('.close').onclick = () => (this.levels.hidden = true);
    this.levels.onclick = (e) => { if (e.target === this.levels) this.levels.hidden = true; }; // click outside the panel
    this.levels.onkeydown = (e) => { if (e.key === 'Escape') this.levels.hidden = true; };
  }

  private settingsReset = () => {}; // disarms the reset button (set in the constructor)

  /** Open the settings panel showing the current values. */
  showSettings(now: Settings) {
    for (const box of this.settings.querySelectorAll<HTMLInputElement>('input')) box.checked = now[box.name as keyof Settings];
    this.settingsReset();
    this.settings.hidden = false;
    this.settings.querySelector<HTMLButtonElement>('.done')!.focus();
  }

  /** Show the main menu. `play` labels the play button; `progress` is the line under it. */
  showMenu(play: string, progress: string) {
    this.menu.querySelector('.play')!.textContent = play;
    this.menu.querySelector('.progress')!.textContent = progress;
    this.overlay.hidden = true;
    this.menu.hidden = false;
    this.menu.querySelector<HTMLButtonElement>('.play')!.focus();
  }

  get menuOpen() {
    return !this.menu.hidden;
  }

  hideMenu() {
    this.menu.hidden = true;
  }

  /** Open the level select; `current` is the level being played. */
  showLevels(tiles: LevelTile[], current: number) {
    const tile = (t: LevelTile, i: number) => {
      const b = document.createElement('button');
      b.textContent = String(i + 1);
      b.title = t.unlocked ? t.title : 'Locked';
      b.disabled = !t.unlocked;
      b.classList.toggle('done', t.done);
      if (i === current) b.setAttribute('aria-current', 'true');
      b.setAttribute('aria-label', `Level ${i + 1}, ${t.title}${t.done ? ', completed' : ''}${t.unlocked ? '' : ', locked'}`);
      b.onclick = () => { this.levels.hidden = true; this.menu.hidden = true; this.onSelect(i); };
      return b;
    };
    // One section per chapter, drawn in that chapter's theme: a mini backdrop, its ring colours, its name.
    const sections = [];
    for (let start = 0; start < tiles.length; start += CHAPTER) {
      const theme = themeFor(start);
      const group = tiles.slice(start, start + CHAPTER);
      const locked = !group[0].unlocked;
      const sec = document.createElement('section');
      sec.className = 'chapter';
      sec.classList.toggle('locked', locked);
      sec.style.setProperty('--accent', theme.accent);
      sec.style.setProperty('--chapter-bg', theme.backdrop);
      sec.innerHTML = `
        <header>
          <span class="swatch">${['c1', 'c2', 'c3', 'c4', 'c5'].map((k) => `<i style="background:${theme.colors[k]}"></i>`).join('')}</span>
          <h3>Chapter ${start / CHAPTER + 1} · ${theme.name}</h3>
          <span class="count">${locked ? '&#128274;' : `${group.filter((t) => t.done).length}/${group.length}`}</span>
        </header>
        <div class="grid"></div>`;
      sec.querySelector('.grid')!.append(...group.map((t, j) => tile(t, start + j)));
      sections.push(sec);
    }
    this.levels.querySelector('.chapters')!.replaceChildren(...sections);
    this.levels.hidden = false;
    const now = this.levels.querySelector<HTMLButtonElement>('[aria-current]');
    now?.focus();
    now?.scrollIntoView({ block: 'center' });
  }

  /** Recolour the UI (CSS variables read by ui.css and the page background). */
  setTheme(theme: Theme) {
    const s = document.documentElement.style;
    s.setProperty('--backdrop', theme.backdrop);
    s.setProperty('--text', theme.text);
    s.setProperty('--accent', theme.accent);
    s.setProperty('--panel', theme.panel);
    s.setProperty('--line', theme.line);
    for (const k of ['c1', 'c3', 'c4']) s.setProperty(`--${k}`, theme.colors[k]); // logo rings
  }

  setLevel(title: string) {
    this.levelEl.textContent = title;
  }

  /** Show a new score, counting up from the current one unless `instant`. */
  setScore(value: number, instant = false) {
    cancelAnimationFrame(this.anim);
    const from = this.shown;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = instant ? 1 : Math.min(1, (now - t0) / COUNT_UP_MS);
      this.shown = Math.round(from + (value - from) * (1 - (1 - k) ** 3)); // ease-out
      this.scoreEl.textContent = String(this.shown);
      if (k < 1) this.anim = requestAnimationFrame(tick);
    };
    tick(t0);
  }

  /** `hasNext` false on the last level (the Next button hides). */
  showComplete(score: number, best: number, hasNext: boolean) {
    this.finalEl.textContent = score >= best ? `Score ${score} (best!)` : `Score ${score} · Best ${best}`;
    this.overlay.querySelector('h2')!.textContent = hasNext ? 'Level complete' : 'All levels complete!';
    this.nextBtn.hidden = !hasNext;
    this.overlay.hidden = false;
    (hasNext ? this.nextBtn : this.overlay.querySelector<HTMLButtonElement>('.replay')!).focus();
  }

  hideComplete() {
    this.overlay.hidden = true;
  }
}
