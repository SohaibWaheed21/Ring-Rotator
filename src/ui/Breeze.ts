// Breeze: gusts of wind in every theme (docs/ui-plan.md). Puffy clouds drifting across the sky, a cool breeze in the forest
// (soft streaks with a few leaves tumbling along), an icy gust in the frost (bright streaks and
// flurrying snow), a stream of bubbles on the reef. During a gust the frame gets the `gust` class, so its bushes sway or its ice
// blocks shiver (ui.css). Gusts come at random intervals and blow either way. Purely visual;
// nothing runs when the player prefers reduced motion.

export type BreezeKind = 'sky' | 'wood' | 'ice' | 'pearl';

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
    this.frame.querySelectorAll('.cloud').forEach((el) => el.remove());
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
    if (this.kind === 'pearl') { // under water: bubbles rise from the seabed instead of wind
      this.spawn('bubble', 18, () => `left:${5 + Math.random() * 90}%; --size:${4 + Math.random() * 10}px;` +
        `animation-duration:${2 + Math.random() * 1.6}s; animation-delay:${Math.random() * 1.4}s; --sway:${(Math.random() - 0.5) * 60}px`);
    } else if (this.kind === 'sky') { // a few soft clouds float past behind the board (opaque, so never over the rings), with light streaks
      this.spawn('cloud', 3, () => `top:${8 + Math.random() * 80}%; --size:${0.6 + Math.random() * 0.7};` +
        `animation-duration:${2.6 + Math.random() * 1.2}s; animation-delay:${Math.random() * 0.8}s`, this.frame);
      this.spawn('streak', 6, () => `top:${5 + Math.random() * 90}%; width:${80 + Math.random() * 140}px;` +
        `animation-duration:${1.2 + Math.random() * 0.6}s; animation-delay:${Math.random() * 1.3}s`);
    } else {
    this.spawn('streak', ice ? 12 : 9, () => `top:${5 + Math.random() * 90}%; width:${80 + Math.random() * 160}px;` +
      `animation-duration:${(ice ? 0.7 : 1.1) + Math.random() * 0.6}s; animation-delay:${Math.random() * 1.3}s`);
    this.spawn(ice ? 'flake' : 'leaf', ice ? 24 : 6, () => `top:${5 + Math.random() * 90}%;` +
      `animation-duration:${(ice ? 1.2 : 2.2) + Math.random() * 0.8}s; animation-delay:${Math.random() * (ice ? 1.2 : 0.7)}s;` +
      `--rise:${(Math.random() - 0.5) * 120}px; --size:${ice ? 3 + Math.random() * 4 : 1}`);
    }

    this.timer = window.setTimeout(() => {
      this.frame.classList.remove('gust');
      this.timer = window.setTimeout(() => this.gust(), between(GAP_MS));
    }, GUST_MS);
  }

  /** Sky only: a puff of cloud and a burst of sparkles where a ring broke (screen px; `size`: the ring's radius in px). */
  poof(x: number, y: number, size: number) {
    if (this.kind !== 'sky' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.spawn('poof', 1, () => `left:${x}px; top:${y}px; --size:${size * 1.7}px`);
    this.spawn('sparkle', 9, () => {
      const a = Math.random() * 2 * Math.PI, d = size * (1.1 + Math.random() * 0.8);
      return `left:${x}px; top:${y}px; --dx:${Math.cos(a) * d}px; --dy:${Math.sin(a) * d}px;` +
        `background:${Math.random() < 0.6 ? '#ffd23f' : '#fff'}; animation-delay:${0.12 + Math.random() * 0.15}s`; // just after the burst
    });
  }

  /** Add `n` flying elements to `parent` (above the board by default); each removes itself when its animation ends. */
  private spawn(cls: string, n: number, style: () => string, parent = this.layer) {
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = cls;
      el.style.cssText = style();
      el.onanimationend = () => el.remove();
      parent.prepend(el); // first child: in the frame that puts it under the edge strips
    }
  }
}
