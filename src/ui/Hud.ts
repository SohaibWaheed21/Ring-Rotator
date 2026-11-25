// Hud: the HTML layer over the canvas. Top bar (level name, score, restart) and the
// level-complete overlay. Game calls its setters and listens through the on* callbacks.
// Placeholder look (styles in ui.css); the final visual identity comes in M7.

const COUNT_UP_MS = 600;

export class Hud {
  onRestart = () => {};

  private readonly levelEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly finalEl: HTMLElement;
  private shown = 0;  // score currently displayed (counts up towards the target)
  private anim = 0;   // requestAnimationFrame id of the running count-up

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="hud">
        <span class="level"></span>
        <span class="score">0</span>
        <button class="restart" aria-label="Restart level">&#8635;</button>
      </div>
      <div class="overlay" hidden>
        <div class="panel">
          <h2>Level complete</h2>
          <p class="final"></p>
          <button class="replay">Replay</button>
        </div>
      </div>`;
    const $ = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    this.levelEl = $('.level');
    this.scoreEl = $('.score');
    this.overlay = $('.overlay');
    this.finalEl = $('.final');
    $('.restart').onclick = () => this.onRestart();
    $('.replay').onclick = () => this.onRestart();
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

  showComplete(score: number) {
    this.finalEl.textContent = `Score ${score}`;
    this.overlay.hidden = false;
  }

  hideComplete() {
    this.overlay.hidden = true;
  }
}
