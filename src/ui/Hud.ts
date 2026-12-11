// Hud: the HTML layer over the canvas. Main menu (title, play, levels, settings), top bar (level
// select, level name, score, fullscreen, settings, restart), the tools at the bottom (hint and bomb, with the bomb's drop and blast),
// the tutorial coach (speech bubble and pointing hand), the hint and bomb ad offer, the chapter title card, the settings panel, the level select (chapters of ten) and the level-complete overlay (chapter steps, Next fills and moves on by itself). Game calls
// its setters and listens through the on* callbacks. Styles in ui.css, colours from the theme.
import { CHAPTER, skyAt, themeFor, type Theme } from '../render/palette';
import { GAME_TITLE } from '../config';
import type { Settings } from '../storage/SaveManager';
import { frameLayers } from './frames';
import { Breeze, type BreezeKind } from './Breeze';

const COUNT_UP_MS = 600;
const CONFIRM_MS = 3000;
const CHEERS = ['Great job!', 'Awesome!', 'Super!', 'Brilliant!', 'You did it!', 'Fantastic!'];
const CONFETTI = 60; // pieces per burst
const TOAST_MS = 2600;
const DROP_MS = 800;  // the bomb's flight from its button to the ring
const BOOM_MS = 900;  // the blast's flash, shockwave and sparks
/** A cartoon bomb: dark body with a shine, a cap, a fuse and its spark. */
const BOMB = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="14" r="7.5" fill="#30324a" stroke="currentColor" stroke-width="1.5"/>
  <path d="M14.3 8.4l2.2-2.2 2.2 2.2-2.2 2.2z" fill="#30324a" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M17.6 6.2c.6-1.8 1.9-2.8 3.6-2.6" fill="none" stroke="#c8873a" stroke-width="1.6" stroke-linecap="round"/>
  <circle class="spark" cx="21.2" cy="3.6" r="1.8" fill="#ffb020"/><path d="M6.6 12.2a4.4 4.4 0 0 1 2.9-3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.75"/></svg>`;
const CARD_MS = 2400; // how long a chapter title card stays before fading out // how long "Reset progress" waits for the second tap

/** One tile in the level select. */
export interface LevelTile { title: string; done: boolean; unlocked: boolean; }

/** A solve time as m:ss. */
const clockText = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Play a one-shot CSS animation class again from the start. */
function restart(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth; // reflow, so the animation starts over
  el.classList.add(cls);
}

/** The tools at the bottom of the screen. */
export type Tool = 'hint' | 'bomb';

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
  onHint = () => {};
  onBomb = () => {};
  onCoachTap = () => {};     // the player tapped the tutorial bubble
  onWatchAd = (_kind: Tool) => {};
  onButton = () => {};       // any button pressed (click sound)
  onGust = (_kind: BreezeKind) => {};

  private readonly levelEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly levels: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly settings: HTMLElement;
  private readonly card: HTMLElement;
  private cardTimer = 0;
  private toastTimer = 0;
  private shown = 0;  // score currently displayed (counts up towards the target)
  private anim = 0;   // requestAnimationFrame id of the running count-up

  private readonly breeze: Breeze;

  /** `frame`: the decorated screen edges behind the board (index.html), moved by the breeze. */
  constructor(private readonly root: HTMLElement, private readonly frame: HTMLElement) {
    // Logo: three interlocked open rings, each slowly turning (outline stroke under a colour stroke).
    const ring = (cx: number, cy: number, c: string, s: string, dir = 'normal') =>
      `<g class="spin" style="--c: var(${c}); --s: ${s}; --dir: ${dir}"><circle class="ol" cx="${cx}" cy="${cy}" r="34"/><circle cx="${cx}" cy="${cy}" r="34"/></g>`;
    root.innerHTML = `
      <div class="breeze" aria-hidden="true"></div>
      <!-- first: every overlay (the menu too) covers the tools -->
      <div class="tools">
        <button class="tool hint-btn" aria-label="Hint"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.6.5 1 1.2 1 2v.7h5.6v-.7c0-.8.4-1.5 1-2A6.5 6.5 0 0 0 12 2.5z" fill="#ffd23f" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 20h5M10.5 22.5h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><b class="count"></b><svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10.5" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.6"/></svg></button>
        <button class="tool bomb-btn" aria-label="Bomb">${BOMB}<b class="count"></b><svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10.5" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.6"/></svg></button>
      </div>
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
        <button class="menu" aria-label="Level select"><span class="ico" aria-hidden="true">&#9776;</span></button>
        <span class="level"></span>
        <span class="score">0</span>
        <button class="fullscreen-btn" aria-label="Fullscreen" hidden><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path class="enter" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path class="leave" d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button class="settings-btn" aria-label="Settings"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10 2h4l.6 2.6 1.9.8 2.3-1.4 2.8 2.8-1.4 2.3.8 1.9L22 10v4l-2.6.6-.8 1.9 1.4 2.3-2.8 2.8-2.3-1.4-1.9.8L14 22h-4l-.6-2.6-1.9-.8-2.3 1.4-2.8-2.8 1.4-2.3-.8-1.9L2 14v-4l2.6-.6.8-1.9-1.4-2.3 2.8-2.8 2.3 1.4 1.9-.8zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg></button>
        <button class="restart" aria-label="Restart level"><span class="ico" aria-hidden="true">&#8635;</span></button>
      </div>
      <!-- the coach sits under every overlay (chapter card, level select, settings) -->
      <span class="coach-hand" aria-hidden="true" hidden>&#128070;</span>
      <p class="coach" role="status" hidden></p>
      <div class="overlay complete" hidden>
        <div class="confetti" aria-hidden="true"></div>
        <div class="panel">
          <h2></h2>
          <p class="level-name"></p>
          <div class="steps" aria-hidden="true"></div>
          <p class="final"><span class="points">0</span><span class="unit">points</span></p>
          <p class="badge"></p>
          <p class="time"></p>
          <p class="chapter-note"></p>
          <div class="actions">
            <button class="to-levels-2" aria-label="Level select">&#9776;</button>
            <button class="replay" aria-label="Replay level">&#8635;</button>
            <button class="next">Next &#9654;</button>
          </div>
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
      <div class="overlay chapter-card" hidden>
        <div class="card">
          <p class="kicker"></p>
          <h1></h1>
          <div class="dots" aria-hidden="true"></div>
          <p class="hint">Tap to start</p>
        </div>
      </div>
      <p class="toast" role="status" hidden></p>
      <div class="overlay ad-offer" hidden>
        <div class="panel">
          <h2></h2>
          <p></p>
          <button class="no-ad">No thanks</button>
          <button class="watch-ad">Watch ad</button>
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
          <p class="credit">Music by Sonican from Pixabay</p>
          <button class="done">Done</button>
        </div>
      </div>`;
    const $ = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    this.breeze = new Breeze($('.breeze'), frame);
    this.breeze.onGust = (kind) => this.onGust(kind);
    root.addEventListener('click', (e) => { if ((e.target as Element).closest('button')) this.onButton(); });
    this.levelEl = $('.level');
    this.scoreEl = $('.score');
    this.overlay = $('.overlay.complete');
    $('.restart').onclick = () => this.onRestart();
    $('.replay').onclick = () => this.onRestart();
    $('.to-levels-2').onclick = () => this.onLevels();
    this.nextBtn = $('.next') as HTMLButtonElement;
    this.nextBtn.onclick = () => this.onNext();
    // Auto-advance: Next fills like a loading bar, then moves on by itself. Choosing anything else stops it.
    this.nextBtn.addEventListener('animationend', (e) => { if (e.animationName === 'autofill' && this.nextBtn.classList.contains('auto')) this.onNext(); });
    const stop = (e: Event) => { if (!this.nextBtn.contains(e.target as Node)) this.nextBtn.classList.remove('auto'); };
    this.overlay.addEventListener('pointerdown', stop);
    this.overlay.addEventListener('keydown', stop);
    document.addEventListener('visibilitychange', () => this.nextBtn.classList.toggle('paused', document.hidden)); // not while the tab is away
    this.levels = $('.levels');
    this.menu = $('.menu.overlay');
    $('.hud .menu').onclick = () => this.onLevels();
    $('.to-levels').onclick = () => this.onLevels();
    $('.play').onclick = () => this.onPlay();
    $('.home').onclick = () => { this.levels.hidden = true; this.onHome(); };
    for (const kind of ['hint', 'bomb'] as const) {
      $(`.${kind}-btn`).onclick = (e) => {
        const btn = e.currentTarget as HTMLElement;
        if (btn.classList.contains('locked')) restart(btn, 'shake'); // Game says when it unlocks
        if (kind === 'hint') this.onHint(); else this.onBomb();
      };
    }
    // Fullscreen, where the browser allows it (not iPhones, nor frames that forbid it): the icon flips to "leave" while on.
    const full = $('.fullscreen-btn');
    full.onclick = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
    // Fullscreen started outside the game (itch.io's corner button, F11): the game cannot leave it (the browser refuses), so the button hides until it ends.
    const outside = matchMedia('(display-mode: fullscreen)');
    const sync = () => {
      const on = !!document.fullscreenElement;
      full.hidden = !document.fullscreenEnabled || (outside.matches && !on);
      full.classList.toggle('on', on);
      full.setAttribute('aria-label', on ? 'Leave fullscreen' : 'Fullscreen');
    };
    document.addEventListener('fullscreenchange', sync);
    outside.addEventListener('change', sync);
    sync();
    $('.coach').onclick = () => this.onCoachTap();
    const offer = $('.ad-offer');
    $('.no-ad').onclick = () => (offer.hidden = true);
    $('.watch-ad').onclick = () => { offer.hidden = true; this.onWatchAd(this.adFor); };
    offer.onkeydown = (e) => { if (e.key === 'Escape') offer.hidden = true; };
    this.card = $('.chapter-card');
    this.card.onclick = () => this.hideChapter();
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
  private adFor: Tool = 'hint';     // what the open ad offer would give

  /** Open the settings panel showing the current values. */
  showSettings(now: Settings) {
    for (const box of this.settings.querySelectorAll<HTMLInputElement>('input')) box.checked = now[box.name as keyof Settings];
    this.settingsReset();
    this.settings.hidden = false;
    this.settings.querySelector<HTMLButtonElement>('.done')!.focus();
  }

  /** Show the main menu. `play` labels the play button; `progress` is the line under it. */
  showMenu(play: string, progress: string) {
    this.breeze.set(null); // the menu covers the board; no gusts behind it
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
      sec.style.setProperty('--chapter-text', theme.text); // its own text colour: light on the dark reef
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
    const soon = document.createElement('section'); // the next chapter, teased
    soon.className = 'chapter locked soon';
    soon.innerHTML = `
      <header><h3>Chapter ${Math.ceil(tiles.length / CHAPTER) + 1} · Coming soon</h3><span class="count">&#128274;</span></header>
      <p>New levels are on the way!</p>`;
    sections.push(soon);
    this.levels.querySelector('.chapters')!.replaceChildren(...sections);
    this.levels.hidden = false;
    const now = this.levels.querySelector<HTMLButtonElement>('[aria-current]');
    now?.focus();
    now?.scrollIntoView({ block: 'center' });
  }

  /** Recolour the UI (CSS variables read by ui.css and the page background). */
  /** A puff of cloud and sparkles at a screen point where a ring broke (only the sky theme shows it). */
  poof(x: number, y: number, size: number) { this.breeze.poof(x, y, size); }

  /** `day`: Sunny Sky's time of day for this level, 0 (morning) to 1 (sunset); noon if left out. */
  setTheme(theme: Theme, day = 0.5) {
    const s = document.documentElement.style;
    const sky = theme.finish === 'plastic' ? skyAt(day) : undefined;
    s.setProperty('--backdrop', sky?.backdrop ?? theme.backdrop);
    if (sky) for (const k of ['sunX', 'sunY', 'sun'] as const) s.setProperty(`--${k}`, sky[k]);
    s.setProperty('--frame', theme.frame ? frameLayers(theme.frame) : 'none');
    for (const side of ['top', 'bottom', 'left', 'right'] as const) s.setProperty(`--frame-${side}`, theme.frame?.[side] ?? 'none');
    this.breeze.set(theme.finish === 'plastic' ? 'sky' : theme.finish); // the sky has no frame, only its sun and drifting clouds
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

  /**
   * The level-complete celebration. `best` is the best score before this run; `unlocked` names a
   * chapter this win opens (finishing a chapter's last level), if any; `hints` and `bombs` are how many it earned.
   */
  showComplete(c: { level: string; score: number; best: number; time: number; bestTime?: number; hasNext: boolean; unlocked?: string; hints: number; bombs: number; colors: string[]; step: number; steps: number }) {
    const $ = (sel: string) => this.overlay.querySelector<HTMLElement>(sel)!;
    $('h2').textContent = c.hasNext ? CHEERS[Math.floor(Math.random() * CHEERS.length)] : 'You finished every level!';
    $('.level-name').textContent = c.level;
    $('.badge').textContent = c.score > c.best ? 'New best!' : `Best ${c.best}`;
    $('.badge').classList.toggle('new', c.score > c.best);
    const faster = c.bestTime !== undefined && c.time < c.bestTime;
    $('.time').textContent = `⏱ ${clockText(c.time)}` + (faster ? ' · New best time!' : c.bestTime !== undefined ? ` · Best ${clockText(c.bestTime)}` : '');
    $('.time').classList.toggle('new', faster);
    $('.chapter-note').textContent = [c.unlocked && `${c.unlocked} unlocked!`, c.hints && `+${c.hints} hint \u{1F4A1}`, c.bombs && `+${c.bombs} bomb \u{1F4A3}`].filter(Boolean).join(' \u00b7 ');
    this.nextBtn.hidden = !c.hasNext;
    // The chapter's levels as steps: done ones filled, this one popping in, the next one pulsing.
    $('.steps').innerHTML = Array.from({ length: c.steps }, (_, i) =>
      `<i class="${i < c.step ? 'done' : i === c.step ? 'done now' : i === c.step + 1 ? 'up-next' : ''}"></i>`).join('');
    this.nextBtn.classList.remove('auto');
    void this.nextBtn.offsetWidth; // restart the fill
    this.nextBtn.classList.toggle('auto', c.hasNext);
    this.overlay.hidden = false;
    countUp($('.points'), c.score);
    burstConfetti($('.confetti'), c.colors);
    (c.hasNext ? this.nextBtn : $('.replay')).focus();
  }

  /**
   * Screen space (CSS px) the board must stay clear of: the top bar, the tools (a row at the bottom, or a
   * column at the right on landscape phones), and on framed themes the decorated edges.
   */
  boardInsets(framed: boolean) {
    const edge = framed ? this.frame.querySelector<HTMLElement>('.left')!.offsetWidth : 12;
    const bar = this.root.querySelector('.hud')!.getBoundingClientRect().bottom;
    const tools = this.root.querySelector('.tools')!.getBoundingClientRect(), column = tools.height > tools.width;
    return {
      top: Math.max(bar, edge),
      right: Math.max(edge, column ? innerWidth - tools.left + 6 : 0),
      bottom: Math.max(edge, column ? 0 : innerHeight - tools.top + 6),
      left: edge,
    };
  }

  /**
   * Hints and bombs open from a certain level on. Before that the tool shows locked (grey, a padlock
   * instead of the count) to make players curious; `celebrate` plays the unlock (padlock pops off, it lights up).
   */
  lockTool(kind: Tool, locked: boolean, celebrate = false) {
    const btn = this.root.querySelector<HTMLElement>(`.${kind}-btn`)!;
    btn.classList.toggle('locked', locked);
    btn.setAttribute('aria-label', `${kind === 'hint' ? 'Hint' : 'Bomb'}${locked ? ' (locked)' : ''}`);
    if (celebrate) restart(btn, 'unlocking');
    else btn.classList.remove('unlocking');
  }

  /** The bomb flies from its button up and over onto screen point (x, y), spinning; resolves as it lands. */
  dropBomb(x: number, y: number) {
    const from = this.root.querySelector('.bomb-btn')!.getBoundingClientRect();
    const sx = from.left + from.width / 2, sy = from.top + from.height / 2, peak = Math.max(40, Math.min(sy, y) - 140);
    const bomb = document.createElement('div');
    bomb.className = 'falling-bomb';
    bomb.innerHTML = BOMB;
    this.root.append(bomb);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return bomb.animate([
      { transform: `translate(${sx}px, ${sy}px) scale(0.8) rotate(0deg)`, easing: 'ease-out' }, // up, slowing
      { transform: `translate(${(sx + x) / 2}px, ${peak}px) scale(1.35) rotate(220deg)`, offset: 0.45, easing: 'ease-in' }, // then falling faster
      { transform: `translate(${x}px, ${y}px) scale(1) rotate(420deg)` },
    ], { duration: reduced ? 1 : DROP_MS, fill: 'forwards' }).finished.then(() => bomb.remove());
  }

  /** The blast at screen point (x, y) over a ring of screen radius r: flash, shockwave, sparks, and the screen shakes. */
  explode(x: number, y: number, r: number) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const boom = document.createElement('div');
    boom.className = 'boom';
    boom.style.cssText = `left:${x}px; top:${y}px; --r:${Math.max(40, r * 1.2)}px`;
    boom.innerHTML = '<i class="flash"></i><i class="wave"></i>' + Array.from({ length: 12 }, (_, i) => `<b style="--a:${i * 30 + Math.random() * 15}deg"></b>`).join('');
    this.root.append(boom);
    setTimeout(() => boom.remove(), BOOM_MS);
    document.querySelector('#game')?.animate(
      [0, -9, 8, -6, 4, -2, 0].map((d, i) => ({ transform: `translate(${d}px, ${i % 2 ? -d : d / 2}px)` })),
      { duration: 380, easing: 'ease-out' });
  }

  /**
   * The tutorial coach: a speech bubble (null hides it). `hand`: a pointing hand at a screen point,
   * swiping along (dx, dy) pixels, to show a drag. `toTool`: the bubble sits just above that tool,
   * its arrow pointing down at it, and the tool pulses; with `tap` a hand taps on the tool too.
   * `cheer`: a bright "well done" bubble. Every new text pops in.
   */
  coach(text: string | null, opts: { hand?: { x: number; y: number; dx: number; dy: number }; toTool?: Tool; tap?: boolean; cheer?: boolean } = {}) {
    const bubble = this.root.querySelector<HTMLElement>('.coach')!;
    const hand = this.root.querySelector<HTMLElement>('.coach-hand')!;
    bubble.hidden = !text;
    bubble.textContent = text ?? '';
    bubble.style.cssText = '';
    bubble.classList.toggle('cheer', !!(text && opts.cheer));
    bubble.classList.remove('wiggle');
    if (text) restart(bubble, 'pop');
    for (const kind of ['hint', 'bomb'] as const) this.root.querySelector(`.${kind}-btn`)!.classList.toggle('pulse', !!text && opts.toTool === kind);
    const tools = this.root.querySelector('.tools')!.getBoundingClientRect(), side = tools.height > tools.width; // a column (landscape phones)
    bubble.classList.toggle('to-tool', !!(text && opts.toTool));
    bubble.classList.toggle('side', !!(text && opts.toTool && side));
    if (text && opts.toTool) { // above the tool (beside it when the tools are a column); the arrow at it, kept inside the bubble
      const t = this.root.querySelector(`.${opts.toTool}-btn`)!.getBoundingClientRect();
      if (side) [bubble.style.right, bubble.style.bottom] = [`${innerWidth - t.left + 16}px`, `${Math.max(8, innerHeight - t.bottom - 10)}px`];
      else bubble.style.bottom = `${innerHeight - t.top + 16}px`;
      const b = bubble.getBoundingClientRect();
      const arrow = side ? t.top + t.height / 2 - b.top : t.left + t.width / 2 - b.left, room = side ? b.height : b.width;
      bubble.style.setProperty('--arrow', `${Math.min(room - 24, Math.max(24, arrow))}px`);
    }
    const tap = text && opts.toTool && opts.tap;
    hand.hidden = !(text && (opts.hand || tap));
    hand.classList.toggle('tap', !!tap);
    if (tap) {
      const t = this.root.querySelector(`.${opts.toTool}-btn`)!.getBoundingClientRect();
      hand.style.cssText = `left:${t.left + t.width / 2}px; top:${t.top + t.height / 2}px`;
    } else if (text && opts.hand) {
      const { x, y, dx, dy } = opts.hand;
      hand.style.cssText = `left:${x}px; top:${y}px; --dx:${dx}px; --dy:${dy}px`;
    }
  }

  /** The player tried something the tutorial does not allow yet: the bubble wiggles to draw the eye. */
  nudgeCoach() {
    const bubble = this.root.querySelector<HTMLElement>('.coach')!;
    if (!bubble.hidden) restart(bubble, 'wiggle');
  }

  setHints(n: number) {
    this.root.querySelector('.hint-btn .count')!.textContent = String(n);
  }

  setBombs(n: number) {
    this.root.querySelector('.bomb-btn .count')!.textContent = String(n);
  }

  /** Out of hints or bombs: offer a rewarded ad for one more. */
  showAdOffer(kind: Tool) {
    const offer = this.root.querySelector<HTMLElement>('.ad-offer')!;
    this.adFor = kind;
    offer.querySelector('h2')!.textContent = kind === 'hint' ? 'Out of hints' : 'Out of bombs';
    offer.querySelector('p')!.textContent = `Watch a short ad to get a ${kind}?`;
    offer.hidden = false;
    offer.querySelector<HTMLButtonElement>('.watch-ad')!.focus();
  }

  /** A short message near the bottom of the screen that fades by itself. */
  toast(text: string) {
    const t = this.root.querySelector<HTMLElement>('.toast')!;
    t.textContent = text;
    t.hidden = false;
    const coach = this.root.querySelector<HTMLElement>('.coach')!; // a coach bubble is showing: sit just above it, not over it
    t.style.bottom = !coach.hidden ? `${innerHeight - coach.getBoundingClientRect().top + 10}px` : '';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (t.hidden = true), TOAST_MS);
  }

  /** Announce a chapter (its number and theme) over the freshly built board; fades out by itself or on a tap. */
  showChapter(n: number, theme: Theme) {
    const $ = (sel: string) => this.card.querySelector<HTMLElement>(sel)!;
    $('.kicker').textContent = `Chapter ${n}`;
    $('h1').textContent = theme.name;
    $('.dots').innerHTML = ['c1', 'c2', 'c3', 'c4', 'c5'].map((k, i) => `<i style="background:${theme.colors[k]}; animation-delay:${0.25 + i * 0.08}s"></i>`).join('');
    this.card.classList.remove('leaving');
    this.card.hidden = false;
    clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => this.hideChapter(), CARD_MS);
  }

  private hideChapter() {
    if (this.card.hidden || this.card.classList.contains('leaving')) return; // already going: a second tap must not cancel the hide below (it left an invisible card over the game)
    clearTimeout(this.cardTimer);
    this.card.classList.add('leaving'); // CSS fade, then hide
    this.cardTimer = window.setTimeout(() => (this.card.hidden = true), 350);
  }

  hideComplete() {
    this.nextBtn.classList.remove('auto');
    this.overlay.hidden = true;
  }
}

/** Count a number up to `to` with an ease-out (instant when the player prefers reduced motion). */
function countUp(el: HTMLElement, to: number) {
  const t0 = performance.now();
  const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
  const tick = (now: number) => {
    const k = ms ? Math.min(1, (now - t0) / ms) : 1;
    el.textContent = String(Math.round(to * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(tick);
  };
  tick(t0);
}

/** Paper confetti in the theme's ring colours, falling once (CSS animation; skipped for reduced motion). */
function burstConfetti(box: HTMLElement, colors: string[]) {
  box.replaceChildren();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < CONFETTI; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%; background:${colors[i % colors.length]};` +
      `animation-delay:${Math.random() * 0.6}s; animation-duration:${1.8 + Math.random() * 1.4}s;` +
      `--spin:${Math.random() > 0.5 ? '' : '-'}${360 + Math.random() * 720}deg; --drift:${(Math.random() - 0.5) * 160}px;`;
    box.append(p);
  }
}
