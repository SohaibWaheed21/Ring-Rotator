// Hud: the HTML layer over the canvas. Main menu (title, play, levels, settings), top bar (level
// select, level name, score, hint, settings, restart), the tutorial coach (speech bubble and pointing hand), the hint ad offer, the chapter title card, the settings panel, the level select (chapters of ten) and the level-complete overlay (chapter steps, Next fills and moves on by itself). Game calls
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
const CARD_MS = 2400; // how long a chapter title card stays before fading out // how long "Reset progress" waits for the second tap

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
  onHint = () => {};
  onCoachTap = () => {};     // the player tapped the tutorial bubble
  onWatchAd = () => {};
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
        <button class="hint-btn" aria-label="Hint"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.6.5 1 1.2 1 2v.7h5.6v-.7c0-.8.4-1.5 1-2A6.5 6.5 0 0 0 12 2.5z" fill="#ffd23f" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 20h5M10.5 22.5h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><b class="count"></b></button>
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
          <h2>Out of hints</h2>
          <p>Watch a short ad to get a hint?</p>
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
    $('.hint-btn').onclick = () => this.onHint();
    $('.coach').onclick = () => this.onCoachTap();
    const offer = $('.ad-offer');
    $('.no-ad').onclick = () => (offer.hidden = true);
    $('.watch-ad').onclick = () => { offer.hidden = true; this.onWatchAd(); };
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
   * chapter this win opens (finishing a chapter's last level), if any; `hints` is how many it earned.
   */
  showComplete(c: { level: string; score: number; best: number; hasNext: boolean; unlocked?: string; hints: number; colors: string[]; step: number; steps: number }) {
    const $ = (sel: string) => this.overlay.querySelector<HTMLElement>(sel)!;
    $('h2').textContent = c.hasNext ? CHEERS[Math.floor(Math.random() * CHEERS.length)] : 'You finished every level!';
    $('.level-name').textContent = c.level;
    $('.badge').textContent = c.score > c.best ? 'New best!' : `Best ${c.best}`;
    $('.badge').classList.toggle('new', c.score > c.best);
    $('.chapter-note').textContent = [c.unlocked && `${c.unlocked} unlocked!`, c.hints && `+${c.hints} hint \u{1F4A1}`].filter(Boolean).join(' \u00b7 ');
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

  /** Screen space (CSS px) the board must stay clear of: the top bar, and on framed themes the decorated edges. */
  boardInsets(framed: boolean) {
    const edge = framed ? this.frame.querySelector<HTMLElement>('.left')!.offsetWidth : 12;
    const bar = this.root.querySelector('.hud')!.getBoundingClientRect().bottom;
    return { top: Math.max(bar, edge), right: edge, bottom: edge, left: edge };
  }

  /** Hints exist from a certain level on: before that the bulb is hidden. */
  showHintButton(on: boolean) {
    this.root.querySelector<HTMLElement>('.hint-btn')!.hidden = !on;
  }

  /**
   * The tutorial coach: a speech bubble (null hides it). `hand`: a pointing hand at a screen point,
   * swiping along (dx, dy) pixels, to show a drag. `toHint`: the bubble sits under the hint button,
   * pointing at it, and the button pulses.
   */
  coach(text: string | null, opts: { hand?: { x: number; y: number; dx: number; dy: number }; toHint?: boolean } = {}) {
    const bubble = this.root.querySelector<HTMLElement>('.coach')!;
    const hand = this.root.querySelector<HTMLElement>('.coach-hand')!;
    const bulb = this.root.querySelector<HTMLElement>('.hint-btn')!;
    bubble.hidden = !text;
    bubble.textContent = text ?? '';
    bubble.classList.toggle('to-hint', !!(text && opts.toHint));
    bulb.classList.toggle('pulse', !!(text && opts.toHint));
    bubble.style.cssText = '';
    if (text && opts.toHint) { // just below the bulb, its arrow under the bulb's centre
      const b = bulb.getBoundingClientRect();
      const right = Math.max(8, innerWidth - b.right - 12);
      bubble.style.cssText = `top:${b.bottom + 14}px; right:${right}px; max-width:${Math.min(420, innerWidth - right - 8)}px; --arrow:${b.width / 2 + Math.max(0, b.right + 12 - innerWidth) + 12}px`; // stays on screen on phones
    }
    hand.hidden = !(text && opts.hand);
    if (text && opts.hand) {
      const { x, y, dx, dy } = opts.hand;
      hand.style.cssText = `left:${x}px; top:${y}px; --dx:${dx}px; --dy:${dy}px`;
    }
  }

  setHints(n: number) {
    this.root.querySelector('.hint-btn .count')!.textContent = String(n);
  }

  showAdOffer() {
    const offer = this.root.querySelector<HTMLElement>('.ad-offer')!;
    offer.hidden = false;
    offer.querySelector<HTMLButtonElement>('.watch-ad')!.focus();
  }

  /** A short message near the bottom of the screen that fades by itself. */
  toast(text: string) {
    const t = this.root.querySelector<HTMLElement>('.toast')!;
    t.textContent = text;
    t.hidden = false;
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
    clearTimeout(this.cardTimer);
    if (this.card.hidden || this.card.classList.contains('leaving')) return;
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
