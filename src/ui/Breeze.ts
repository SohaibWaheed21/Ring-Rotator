// Breeze: gusts of wind in themes with a frame (docs/ui-plan.md). A cool breeze in the forest
// (soft streaks with a few leaves tumbling along), an icy gust in the frost (bright streaks and
// flurrying snow). During a gust the frame gets the `gust` class, so its bushes sway or its ice
// blocks shiver (ui.css). Gusts come at random intervals and blow either way. Purely visual;
// nothing runs when the player prefers reduced motion.

export type BreezeKind = 'wood' | 'ice';

const GUST_MS = 2600;                  // how long the frame moves per gust
const GAP_MS: [number, number] = [5000, 13000]; // quiet time between gusts (random in this range)
const FIRST_MS: [number, number] = [1500, 4000]; // first gust after a level starts

const between = ([lo, hi]: [number, number]) => lo + Math.random() * (hi - lo);

export class Breeze {
  private kind: BreezeKind | null = null;
  private timer = 0;
  onGust = (_kind: BreezeKind) => {}; // e.g. to play the wind sound

  /** `layer`: where streaks and particles fly (above the board, below the HUD); `frame`: the screen edges. */
  constructor(private readonly layer: HTMLElement, private readonly frame: HTMLElement) {}

  /** Start gusts of this kind, or stop them (null). Calling it again with the same kind keeps the rhythm. */
  set(kind: BreezeKind | null) {
    if (kind === this.kind) return;
    this.kind = kind;
    clearTimeout(this.timer);
    this.layer.replaceChildren();
    this.frame.classList.remove('gust');
    this.frame.dataset.kind = kind ?? '';
    this.layer.dataset.kind = kind ?? '';
    if (kind && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.timer = window.setTimeout(() => this.gust(), between(FIRST_MS));
  }

  private gust() {
    const dir = Math.random() < 0.5 ? 1 : -1; // blow left-to-right or right-to-left
    for (const el of [this.frame, this.layer]) el.style.setProperty('--dir', String(dir));
    this.frame.classList.remove('gust');
    void this.frame.offsetWidth; // restart the CSS animation
    this.frame.classList.add('gust');

    const ice = this.kind === 'ice';
    this.onGust(this.kind!);
    this.spawn('streak', ice ? 12 : 9, () => `top:${5 + Math.random() * 90}%; width:${80 + Math.random() * 160}px;` +
      `animation-duration:${(ice ? 0.7 : 1.1) + Math.random() * 0.6}s; animation-delay:${Math.random() * 1.3}s`);
    this.spawn(ice ? 'flake' : 'leaf', ice ? 24 : 6, () => `top:${5 + Math.random() * 90}%;` +
      `animation-duration:${(ice ? 1.2 : 2.2) + Math.random() * 0.8}s; animation-delay:${Math.random() * (ice ? 1.2 : 0.7)}s;` +
      `--rise:${(Math.random() - 0.5) * 120}px; --size:${ice ? 3 + Math.random() * 4 : 1}`);

    this.timer = window.setTimeout(() => {
      this.frame.classList.remove('gust');
      this.timer = window.setTimeout(() => this.gust(), between(GAP_MS));
    }, GUST_MS);
  }

  /** Add `n` flying elements; each removes itself when its animation ends. */
  private spawn(cls: string, n: number, style: () => string) {
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = cls;
      el.style.cssText = style();
      el.onanimationend = () => el.remove();
      this.layer.append(el);
    }
  }
}
