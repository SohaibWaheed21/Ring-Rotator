// Game: the glue between layers (gameplan 5.3). Pointer drags arrive from
// RotationController, go to engine.rotateBy(), and the returned events fan out to the
// renderer (BoardView), Score, the HUD and the platform adapter. Nothing else connects layers.
import { Engine, distToBar } from '../engine/Engine';
import type { LevelDef, MoveResult } from '../engine/types';
import type { SceneManager } from '../render/SceneManager';
import { BoardView } from '../render/BoardView';
import { Effects } from '../render/Effects';
import { RotationController } from '../input/RotationController';
import type { Hud } from '../ui/Hud';
import type { PlatformAdapter } from '../platform/PlatformAdapter';
import type { SaveManager } from '../storage/SaveManager';
import { Score } from './Score';
import { nextHint } from '../engine/hint';
import { UNLOCK_ALL } from '../config';
import { CHAPTER, themeFor, useTheme } from '../render/palette';

const BUZZ_GAP_MS = 250; // a locked ring reports on every drag step; buzz once, not continuously
const VIEW_MARGIN = 1.2; // room around the board for the HUD and departing rings
const FRAMED_MARGIN = 1.35; // themes with decorated edges (bushes, ice) take about a tenth of each side

export class Game {
  private index = 0;
  private level!: LevelDef;
  private engine!: Engine;
  private board?: BoardView;
  private lastBuzz = -Infinity;
  private run = 0; // bumped on every (re)start, so stale animations cannot finish an old run
  private readonly fx: Effects;
  private readonly score = new Score();

  constructor(
    private readonly view: SceneManager,
    private readonly hud: Hud,
    private readonly platform: PlatformAdapter,
    private readonly levels: readonly (readonly LevelDef[])[], // per level: its board variants
    private readonly save: SaveManager,
  ) {
    this.fx = new Effects(view.scene);
    const e = () => this.engine;
    new RotationController(view.canvas, view,
      () => [...e().state.present].flatMap((id) => e().rings.get(id) ?? []),
      {
        grab: (id) => this.board?.highlight(id, true),
        rotate: (id, delta) => this.apply(id, e().rotateBy(id, delta)),
        slide: (id, delta) => this.apply(id, e().slideBy(id, delta)),
        release: (id) => this.board?.highlight(id, false),
      },
      () => e().presentBars().map((id) => {
        const bar = e().bars.get(id)!;
        return { id, axis: bar.axis, width: bar.width, distance: (x: number, y: number) => distToBar(bar, e().state.offset[id], x, y) };
      }));
    hud.onRestart = () => this.start(this.index, true);
    hud.onNext = () => this.start(Math.min(this.index + 1, levels.length - 1));
    hud.onSelect = (i) => this.start(i);
    hud.onPlay = () => { hud.hideMenu(); this.start(this.resumeIndex()); };
    hud.onHome = () => this.showMenu();
    hud.onSettings = () => hud.showSettings(save.settings);
    hud.onHint = () => this.hint();
    hud.onWatchAd = async () => {
      platform.gameplayStop(); // portals pause the game around an ad
      const rewarded = await platform.showRewardedAd();
      platform.gameplayStart();
      if (!rewarded) return;
      save.addHints(1);
      this.hint(); // spend it right away: that is what the player asked for
    };
    hud.onSetting = (key, on) => save.setSetting(key, on);
    hud.onReset = () => {
      save.resetProgress();
      hud.setHints(save.hints);
      if (hud.menuOpen) this.showMenu(); // refresh "Continue" and the progress line
    };
    hud.onLevels = () => {
      const ids = levels.map((boards) => boards[0].id);
      hud.showLevels(levels.map((boards, i) => ({
        title: boards[0].title ?? boards[0].id,
        done: save.isCompleted(ids[i]),
        unlocked: UNLOCK_ALL || save.isUnlocked(ids, i),
      })), hud.menuOpen ? this.resumeIndex() : this.index); // from the menu, mark where Play would go
    };
  }

  /** The title screen. Play continues at the first unfinished level. */
  showMenu() {
    if (this.board) this.platform.gameplayStop();
    this.hud.setTheme(themeFor(this.resumeIndex())); // menu colours follow the chapter the player is in
    const done = this.levels.filter((boards) => this.save.isCompleted(boards[0].id)).length;
    this.hud.showMenu(done ? `Continue · Level ${this.resumeIndex() + 1}` : 'Play', `${done} / ${this.levels.length} levels done`);
  }

  /** Where a returning player continues: the first level not yet completed. */
  resumeIndex() {
    return this.save.resumeIndex(this.levels.map((boards) => boards[0].id));
  }

  /** Start level `index` on its first board; `sameBoard` marks a restart (no chapter card). */
  start(index: number, sameBoard = false) {
    this.run++;
    this.board?.dispose();
    this.index = index;
    const boards = this.levels[index];
    const level = (this.level = boards[0]); // every player gets the same board (experiment G6); other variants kept for later
    const theme = themeFor(index);
    useTheme(theme); // before the board is built: its materials read the palette
    this.hud.setTheme(theme);
    if (!sameBoard && index % CHAPTER === 0 && !this.save.isCompleted(boards[0].id)) this.hud.showChapter(index / CHAPTER + 1, theme); // first visit to a chapter
    this.engine = new Engine(level);
    this.board = new BoardView(this.view.scene, this.engine, this.fx);
    this.score.reset();
    this.hud.setLevel(`${index + 1} · ${level.title ?? level.id}`);
    this.hud.setScore(0, true);
    this.hud.setHints(this.save.hints);
    this.hud.hideComplete();
    this.fitView(level, theme.frame ? FRAMED_MARGIN : VIEW_MARGIN);
    this.platform.gameplayStart();
  }

  /** Fan a move's events out to the board, score, HUD and save. */
  private async apply(id: string, res: MoveResult) {
    const departed: string[] = [];
    for (const e of res.events) {
      if (e.type === 'locked') { this.board!.shake(id); this.buzz(15); }
      if (e.type === 'departed') departed.push(e.id);
    }
    if (!departed.length) return;
    this.buzz(40);

    this.hud.setScore(this.score.addMove(departed.length));
    const run = this.run;
    await Promise.all(departed.map((d) => this.board!.depart(d)));
    if (run === this.run && this.engine.isComplete()) {
      await Promise.all(this.engine.presentBars().map((b) => this.board!.depart(b))); // leftover bars shatter too
      if (run !== this.run) return;
      this.platform.gameplayStop();
      const best = this.save.best(this.level.id);
      const hints = this.save.complete(this.level.id, this.score.total);
      this.hud.setHints(this.save.hints);
      const hasNext = this.index < this.levels.length - 1;
      const theme = themeFor(this.index);
      this.hud.showComplete({
        level: `Level ${this.index + 1} · ${this.level.title ?? this.level.id}`,
        score: this.score.total,
        best,
        hasNext,
        unlocked: hasNext && (this.index + 1) % CHAPTER === 0 ? `Chapter ${(this.index + 1) / CHAPTER + 1}` : undefined,
        hints,
        colors: ['c1', 'c2', 'c3', 'c4', 'c5'].map((k) => theme.colors[k]),
      });
    }
  }

  /** Show the next useful move; costs a hint only when one is found. Out of hints: offer an ad. */
  private hint() {
    if (!this.board || this.engine.isComplete()) return;
    if (this.save.hints < 1) return this.hud.showAdOffer();
    const move = nextHint(this.engine, this.level.meta?.solution ?? []);
    if (!move) return this.hud.toast('No hint from here. Try restarting!');
    this.save.useHint();
    this.hud.setHints(this.save.hints);
    this.board.hint(move);
    this.hud.toast('bar' in move ? 'Slide the glowing rod' : 'Turn the glowing ring until its gap reaches the circle');
  }

  /** A short vibration on phones, if the player allows it; at most one every BUZZ_GAP_MS. */
  private buzz(ms: number) {
    const now = performance.now();
    if (!this.save.settings.vibration || now - this.lastBuzz < BUZZ_GAP_MS) return;
    this.lastBuzz = now;
    navigator.vibrate?.(ms);
  }

  private fitView({ rings, bars = [] }: LevelDef, margin: number) {
    const xs = [...rings.flatMap((r) => [r.cx - r.r - r.tube, r.cx + r.r + r.tube]), ...bars.flatMap((b) => b.points.map((p) => p[0]))];
    const ys = [...rings.flatMap((r) => [r.cy - r.r - r.tube, r.cy + r.r + r.tube]), ...bars.flatMap((b) => b.points.map((p) => p[1]))];
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    this.view.fit((minX + maxX) / 2, (minY + maxY) / 2, (Math.max(maxX - minX, maxY - minY) / 2) * margin);
  }
}
