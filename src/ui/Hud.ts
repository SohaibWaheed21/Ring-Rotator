// Hud: the HTML layer over the canvas. Top bar (level select, level name, score, restart),
// the level select grid and the level-complete overlay. Game calls its setters and listens through the on* callbacks.
// Placeholder look (styles in ui.css); the final visual identity comes in M7.

import type { Theme } from '../render/palette';

const COUNT_UP_MS = 600;

/** One tile in the level select. */
export interface LevelTile { title: string; done: boolean; unlocked: boolean; }

export class Hud {
  onRestart = () => {};
  onNext = () => {};
  onMenu = () => {};
  onSelect = (_index: number) => {};

  private readonly levelEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly finalEl: HTMLElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly levels: HTMLElement;
  private shown = 0;  // score currently displayed (counts up towards the target)
  private anim = 0;   // requestAnimationFrame id of the running count-up

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="hud">
        <button class="menu" aria-label="Level select">&#9776;</button>
        <span class="level"></span>
        <span class="score">0</span>
        <button class="restart" aria-label="Restart level">&#8635;</button>
      </div>
      <div class="overlay" hidden>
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
          <div class="grid"></div>
          <button class="close">Close</button>
        </div>
      </div>`;
    const $ = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    this.levelEl = $('.level');
    this.scoreEl = $('.score');
    this.overlay = $('.overlay');
    this.finalEl = $('.final');
    $('.restart').onclick = () => this.onRestart();
    $('.replay').onclick = () => this.onRestart();
    this.nextBtn = $('.next') as HTMLButtonElement;
    this.nextBtn.onclick = () => this.onNext();
    this.levels = $('.levels');
    $('.menu').onclick = () => this.onMenu();
    $('.close').onclick = () => (this.levels.hidden = true);
    this.levels.onclick = (e) => { if (e.target === this.levels) this.levels.hidden = true; }; // click outside the panel
    this.levels.onkeydown = (e) => { if (e.key === 'Escape') this.levels.hidden = true; };
  }

  /** Open the level select; `current` is the level being played. */
  showLevels(tiles: LevelTile[], current: number) {
    const grid = this.levels.querySelector('.grid')!;
    grid.replaceChildren(...tiles.map((t, i) => {
      const b = document.createElement('button');
      b.textContent = String(i + 1);
      b.title = t.unlocked ? t.title : 'Locked';
      b.disabled = !t.unlocked;
      b.classList.toggle('done', t.done);
      if (i === current) b.setAttribute('aria-current', 'true');
      b.setAttribute('aria-label', `Level ${i + 1}, ${t.title}${t.done ? ', completed' : ''}${t.unlocked ? '' : ', locked'}`);
      b.onclick = () => { this.levels.hidden = true; this.onSelect(i); };
      return b;
    }));
    this.levels.hidden = false;
    grid.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
  }

  /** Recolour the UI (CSS variables read by ui.css and the page background). */
  setTheme(theme: Theme) {
    const s = document.documentElement.style;
    s.setProperty('--backdrop', theme.backdrop);
    s.setProperty('--text', theme.text);
    s.setProperty('--accent', theme.accent);
    s.setProperty('--panel', theme.panel);
    s.setProperty('--line', theme.line);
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
