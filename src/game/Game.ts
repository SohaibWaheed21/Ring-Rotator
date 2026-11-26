// Game: the glue between layers (gameplan 5.3). Pointer drags arrive from
// RotationController, go to engine.rotateBy(), and the returned events fan out to the
// renderer (BoardView), Score, the HUD and the platform adapter. Nothing else connects layers.
import { Engine } from '../engine/Engine';
import type { LevelDef } from '../engine/types';
import type { SceneManager } from '../render/SceneManager';
import { BoardView } from '../render/BoardView';
import { Effects } from '../render/Effects';
import { RotationController } from '../input/RotationController';
import type { Hud } from '../ui/Hud';
import type { PlatformAdapter } from '../platform/PlatformAdapter';
import type { SaveManager } from '../storage/SaveManager';
import { Score } from './Score';

const VIEW_MARGIN = 1.2; // room around the board for the HUD and departing rings

export class Game {
  private index = 0;
  private level!: LevelDef;
  private engine!: Engine;
  private board?: BoardView;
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
    new RotationController(view.canvas, view, () => [...this.engine.state.present].map((id) => this.engine.rings.get(id)!), {
      grab: (id) => this.board?.highlight(id, true),
      rotate: (id, delta) => this.rotate(id, delta),
      release: (id) => this.board?.highlight(id, false),
    });
    hud.onRestart = () => this.start(this.index, true);
    hud.onNext = () => this.start(Math.min(this.index + 1, levels.length - 1));
  }

  /** Where a returning player continues: the first level not yet completed. */
  resumeIndex() {
    return this.save.resumeIndex(this.levels.map((boards) => boards[0].id));
  }

  /** Start level `index` on a randomly dealt board variant, or the same board again (`sameBoard`, used by restart). */
  start(index: number, sameBoard = false) {
    this.run++;
    this.board?.dispose();
    this.index = index;
    const boards = this.levels[index];
    const level = (this.level = sameBoard ? this.level : boards[Math.floor(Math.random() * boards.length)]);
    this.engine = new Engine(level);
    this.board = new BoardView(this.view.scene, this.engine, this.fx);
    this.score.reset();
    this.hud.setLevel(`${index + 1} · ${level.title ?? level.id}`);
    this.hud.setScore(0, true);
    this.hud.hideComplete();
    this.fitView(level);
    this.platform.gameplayStart();
  }

  private async rotate(id: string, delta: number) {
    const res = this.engine.rotateBy(id, delta);
    const departed: string[] = [];
    for (const e of res.events) {
      if (e.type === 'locked') this.board!.shake(id);
      if (e.type === 'departed') departed.push(e.id);
    }
    if (!departed.length) return;

    this.hud.setScore(this.score.addMove(departed.length));
    const run = this.run;
    await Promise.all(departed.map((d) => this.board!.depart(d)));
    if (run === this.run && this.engine.isComplete()) {
      this.platform.gameplayStop();
      const best = this.save.best(this.level.id);
      this.save.complete(this.level.id, this.score.total);
      this.hud.showComplete(this.score.total, best, this.index < this.levels.length - 1);
    }
  }

  private fitView({ rings }: LevelDef) {
    const ext = (r: (typeof rings)[number]) => r.r + r.tube;
    const minX = Math.min(...rings.map((r) => r.cx - ext(r)));
    const maxX = Math.max(...rings.map((r) => r.cx + ext(r)));
    const minY = Math.min(...rings.map((r) => r.cy - ext(r)));
    const maxY = Math.max(...rings.map((r) => r.cy + ext(r)));
    this.view.fit((minX + maxX) / 2, (minY + maxY) / 2, (Math.max(maxX - minX, maxY - minY) / 2) * VIEW_MARGIN);
  }
}
