// Hud: the HTML layer over the canvas. Top bar (level name, score, restart) and the
// level-complete overlay. Game calls its setters and listens through the on* callbacks.
// Placeholder look (styles in ui.css); the final visual identity comes in M7.

const COUNT_UP_MS = 600;

export class Hud {
  onRestart = () => {};
  onNext = () => {};

  private readonly levelEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly finalEl: HTMLElement;
  private readonly nextBtn: HTMLButtonElement;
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
          <button class="next">Next</button>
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
