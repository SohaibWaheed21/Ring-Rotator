// Game: the glue between layers (gameplan 5.3). Pointer drags arrive from
// RotationController, go to engine.rotateBy(), and the returned events fan out to the
// renderer (BoardView), Score, the HUD and the platform adapter. Nothing else connects layers.
import { Engine, distToBar } from '../engine/Engine';
import type { LevelDef, Move, MoveResult } from '../engine/types';
import type { SceneManager } from '../render/SceneManager';
import { BoardView } from '../render/BoardView';
import { Effects } from '../render/Effects';
import { RotationController } from '../input/RotationController';
import type { Hud } from '../ui/Hud';
import type { PlatformAdapter } from '../platform/PlatformAdapter';
import type { SaveManager } from '../storage/SaveManager';
import { Score } from './Score';
import { nextHint } from '../engine/hint';
import { Sound } from '../audio/Sound';
import { prewarmFinishes } from '../render/Materials';
import { DEV_HINTS, UNLOCK_ALL } from '../config';
import { CHAPTER, themeFor, useTheme } from '../render/palette';
import { angDelta } from '../engine/angles';

const TICK_ANGLE = 0.22; // radians of turning per tick sound
const TICK_SLIDE = 18;   // world units of rod sliding per tick sound
const BUZZ_GAP_MS = 250; // a locked ring reports on every drag step; buzz once, not continuously
const VIEW_MARGIN = 1.03; // a little room around the board, inside the space the top bar and frame leave (every pixel counts on phones)
const HINTS_FROM = 4;    // level index (0-based) from which the hint button shows: level 5
const HINT_SEARCH_MS = 8000; // longest the off-plan hint search may run before giving up
const SWIPE_PX = 70;     // how far the tutorial hand swipes

/** The board's state as text, to tell whether it changed. */
const boardKey = (e: Engine) => JSON.stringify([e.state.gapAngle, e.state.offset, [...e.state.present]]);

export class Game {
  private index = 0;
  private level!: LevelDef;
  private engine!: Engine;
  private board?: BoardView;
  private lastBuzz = -Infinity;
  private lastLockSound = -Infinity;
  private turned = 0; // turning or sliding since the last tick sound
  private readonly sound = new Sound();
  private run = 0; // bumped on every (re)start, so stale animations cannot finish an old run
  private prewarmed = false;
  private prepared?: { index: number; engine: Engine; board: BoardView }; // the next level, built hidden ahead of time
  private readonly fx: Effects;
  private readonly score = new Score();
  private tutorial?: { ring: string; step: 'turn' | 'aim' }; // level 1's walkthrough, while it runs
  private hintCoach = false; // the one-time hint tutorial is showing

  constructor(
    private readonly view: SceneManager,
    private readonly hud: Hud,
    private readonly platform: PlatformAdapter,
    private readonly levels: readonly (readonly LevelDef[])[], // per level: its board variants
    private readonly save: SaveManager,
  ) {
    this.fx = new Effects(view.scene);
    if (save.hints < DEV_HINTS) save.addHints(DEV_HINTS - save.hints); // dev only: plenty of hints for testing
    view.whileBusy(() => this.fx.busy || !!this.board?.busy); // otherwise the scene draws only after a change
    const e = () => this.engine;
    new RotationController(view.canvas, view,
      () => [...e().state.present].flatMap((id) => e().rings.get(id) ?? []),
      {
        grab: (id) => { this.board?.highlight(id, true); this.view.invalidate(); this.sound.play('grab'); this.tutorialGrab(id); },
        rotate: (id, delta) => this.apply(id, e().rotateBy(id, delta), Math.abs(delta) / TICK_ANGLE),
        slide: (id, delta) => this.apply(id, e().slideBy(id, delta), Math.abs(delta) / TICK_SLIDE),
        release: (id) => { this.board?.highlight(id, false); this.view.invalidate(); },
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
    hud.onCoachTap = () => { if (this.hintCoach) this.endHintCoach(); };
    hud.onWatchAd = async () => {
      platform.gameplayStop(); // portals pause the game and its sound around an ad
      this.sound.pause();
      const rewarded = await platform.showRewardedAd();
      this.sound.resume();
      platform.gameplayStart();
      if (!rewarded) return;
      save.addHints(1);
      this.hint(); // spend it right away: that is what the player asked for
    };
    hud.onSetting = (key, on) => {
      save.setSetting(key, on);
      this.sound.setEnabled(save.settings.sound, save.settings.music);
    };
    hud.onButton = () => this.sound.play('click');
    hud.onGust = (kind) => this.sound.gust(kind);
    this.sound.setEnabled(save.settings.sound, save.settings.music);
    // Browsers allow audio only after a gesture; on phones a touch counts only when the finger lifts (pointerup/touchend), not on pointerdown.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, () => this.sound.unlock(), true);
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
    this.hud.coach(null);
    this.sound.setMood('menu');
    this.hud.setTheme(themeFor(this.resumeIndex())); // menu colours follow the chapter the player is in
    this.sound.setTheme(themeFor(this.resumeIndex()).finish);
    const done = this.levels.filter((boards) => this.save.isCompleted(boards[0].id)).length;
    this.hud.showMenu(done ? `Continue · Level ${this.resumeIndex() + 1}` : 'Play', `${done} / ${this.levels.length} levels done`);
    setTimeout(() => this.prepare(this.resumeIndex()), 200); // build the level Play will open, behind the menu
  }

  /**
   * Build level `index` hidden and compile its shaders, so starting it later is instant. Runs
   * while the menu or the level-complete screen covers the board (in its own theme, then restores).
   */
  private prepare(index: number) {
    if (index >= this.levels.length || this.prepared?.index === index) return;
    this.prepared?.board.dispose(false);
    useTheme(themeFor(index));
    const engine = new Engine(this.levels[index][0]);
    const board = new BoardView(this.view.scene, engine, this.fx, true);
    useTheme(themeFor(this.index)); // the board on screen keeps its theme (shards, hint marker)
    this.prepared = { index, engine, board };
    void board.compile();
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
    this.hud.setTheme(theme, (index % CHAPTER) / (CHAPTER - 1)); // chapter 1's sky runs from morning to sunset
    this.sound.setTheme(theme.finish);
    if (!sameBoard && index % CHAPTER === 0 && !this.save.isCompleted(boards[0].id)) { // first visit to a chapter
      this.hud.showChapter(index / CHAPTER + 1, theme);
      this.sound.play('chapter');
    }
    const ready = this.prepared?.index === index && !sameBoard ? this.prepared : undefined; // another level's stays prepared (Replay, then Next)
    if (ready) { // built hidden ahead of time (behind the menu or the level-complete screen)
      this.prepared = undefined;
      [this.engine, this.board] = [ready.engine, ready.board];
      this.board.show();
    } else {
      this.engine = new Engine(level);
      this.board = new BoardView(this.view.scene, this.engine, this.fx);
    }
    this.score.reset();
    this.hud.setLevel(`${index + 1} · ${level.title ?? level.id}`);
    this.hud.setScore(0, true);
    this.hud.setHints(this.save.hints);
    this.hud.hideComplete();
    this.fitView(level, !!theme.frame);
    this.sound.setMood('play');
    this.hud.showHintButton(index >= HINTS_FROM);
    this.coachLevel(index, level);
    const run = this.run;
    this.view.scene.executeWhenReady(() => {
      if (run !== this.run) return;
      this.view.invalidate();
      this.fx.warm(level.rings.map((r) => r.color)); // then the shard shaders, so the first break does not stall (after the board, not competing with it)
      if (!this.prewarmed) { // and once per session, the other themes' ring shaders
        this.prewarmed = true;
        const ring = this.board?.anyRingMesh();
        if (ring) void prewarmFinishes(this.view.scene, ring);
      }
    });
    this.platform.gameplayStart();
  }

  /** Fan a move's events out to the board, score, HUD and save. */
  private async apply(id: string, res: MoveResult, ticks = 0) {
    this.view.invalidate();
    if (res.ok && (this.turned += ticks) >= 1) { this.turned = 0; this.sound.play('tick'); }
    const departed: string[] = [];
    for (const e of res.events) {
      if (e.type === 'locked') {
        this.board!.shake(id);
        this.buzz(15);
        const now = performance.now();
        if (now - this.lastLockSound > BUZZ_GAP_MS) { this.lastLockSound = now; this.sound.play('locked'); }
      }
      if (e.type === 'departed') departed.push(e.id);
    }
    if (!departed.length) return;
    this.buzz(40);
    if (this.tutorial) { this.tutorial = undefined; this.hud.coach(null); } // freed: the walkthrough is done
    const total = this.level.rings.length + (this.level.bars?.length ?? 0);
    this.sound.setProgress(1 - this.engine.state.present.size / total); // the music opens up as the board empties

    this.hud.setScore(this.score.addMove(departed.length));
    const run = this.run;
    await Promise.all(departed.map((d, k) => this.board!.depart(d, (at) => { // cascades climb in pitch
      this.sound.shatter(k + 1);
      if (at) this.poof(at.x, at.y, at.r);
    })));
    if (run === this.run && this.engine.isComplete()) {
      await Promise.all(this.engine.presentBars().map((b) => this.board!.depart(b, () => this.sound.shatter()))); // leftover bars shatter too
      if (run !== this.run) return;
      this.platform.gameplayStop();
      if (this.hintCoach) this.endHintCoach(); // solved without it: do not show it again
      this.sound.setMood('win');
      const best = this.save.best(this.level.id);
      const hints = this.save.complete(this.level.id, this.score.total);
      this.hud.setHints(this.save.hints);
      const hasNext = this.index < this.levels.length - 1;
      const theme = themeFor(this.index);
      this.sound.play('complete');
      setTimeout(() => { if (run === this.run && hasNext) this.prepare(this.index + 1); }, 900); // build the next level while the player celebrates (after the last shards)
      this.hud.showComplete({
        level: `Level ${this.index + 1} · ${this.level.title ?? this.level.id}`,
        score: this.score.total,
        best,
        hasNext,
        unlocked: hasNext && (this.index + 1) % CHAPTER === 0 ? `Chapter ${(this.index + 1) / CHAPTER + 1}` : undefined,
        hints,
        colors: ['c1', 'c2', 'c3', 'c4', 'c5'].map((k) => theme.colors[k]),
        step: this.index % CHAPTER,
        steps: CHAPTER,
      });
    }
  }

  /** Show the next useful move; costs a hint only when one is found. Out of hints: offer an ad. */
  private async hint() {
    if (!this.board || this.engine.isComplete() || this.hintSearch) return;
    if (this.hintCoach) this.endHintCoach();
    if (this.save.hints < 1) return this.hud.showAdOffer();
    const move = nextHint(this.engine, this.level.meta?.solution ?? []) ?? (await this.searchHint());
    if (move === undefined) return; // the board changed while searching: that hint is stale
    if (!move) return this.hud.toast('No hint from here. Try restarting!');
    this.save.useHint();
    this.hud.setHints(this.save.hints);
    this.board!.hint(move);
    this.sound.play('hint');
    this.hud.toast('bar' in move ? 'Slide the glowing rod' : 'Turn the glowing ring until its gap reaches the circle');
  }

  private hintSearch: Worker | null = null;

  /** Off the stored plan: search from the board as it is, in a worker. null = none in time, undefined = board changed meanwhile. */
  private searchHint(): Promise<Move | null | undefined> {
    this.hud.toast('Thinking…');
    const engine = this.engine, key = boardKey(engine);
    const worker = (this.hintSearch = new Worker(new URL('../engine/hintWorker.ts', import.meta.url), { type: 'module' }));
    return new Promise<Move | null>((done) => {
      const timer = setTimeout(() => done(null), HINT_SEARCH_MS);
      worker.onmessage = (e) => { clearTimeout(timer); done(e.data); };
      worker.onerror = () => { clearTimeout(timer); done(null); };
      worker.postMessage({ level: this.level, state: engine.snapshot() });
    }).then((move) => {
      worker.terminate();
      this.hintSearch = null;
      return engine === this.engine && boardKey(engine) === key && !engine.isComplete() ? move : undefined;
    });
  }

  /**
   * Tutorials. Level 1 walks the player through the first turn: a hand swipes on the ring to turn
   * and the hint marker shows where its gap must go. The first level with hints (level 5) points
   * at the bulb once (until the player uses it, taps the bubble, or solves the level).
   */
  private coachLevel(index: number, level: LevelDef) {
    this.tutorial = undefined;
    this.hintCoach = false;
    this.hud.coach(null);
    const first = level.meta?.solution?.[0];
    if (index === 0 && first && 'ring' in first) {
      this.tutorial = { ring: first.ring, step: 'turn' };
      this.board!.hint(first, true);
      const def = this.engine.rings.get(first.ring)!, a = this.engine.state.gapAngle[first.ring] + Math.PI / 2; // a quarter turn from the gap: on the tube, clear of the target marker
      const turn = Math.sign(angDelta(this.engine.state.gapAngle[first.ring], first.gapAngle)) || 1;
      // shortcut: the hand is placed once; after a window resize it points beside the ring until the player grabs it
      const at = (t: number) => this.view.toScreen(def.cx + def.r * Math.cos(t), def.cy + def.r * Math.sin(t));
      const [x, y] = at(a), [x2, y2] = at(a + turn * 0.2), len = Math.hypot(x2 - x, y2 - y) || 1; // along the tube, on screen (the view may be turned)
      this.hud.coach('Drag the glowing ring to turn it', { hand: { x, y, dx: ((x2 - x) / len) * SWIPE_PX, dy: ((y2 - y) / len) * SWIPE_PX } });
    } else if (index >= HINTS_FROM && !this.save.hasSeen('hints')) {
      this.hintCoach = true;
      this.hud.coach('Stuck? Tap the bulb for a hint. Finishing levels earns more!', { toHint: true });
    }
  }

  /** A ring broke at world (x, y) with radius r: hand the HUD its spot on screen for the sky's cloud poof. */
  private poof(x: number, y: number, r: number) {
    const [sx, sy] = this.view.toScreen(x, y), [ex, ey] = this.view.toScreen(x + r, y);
    this.hud.poof(sx, sy, Math.hypot(ex - sx, ey - sy));
  }

  private tutorialGrab(id: string) {
    if (this.tutorial?.step !== 'turn' || id !== this.tutorial.ring) return;
    this.tutorial.step = 'aim';
    this.hud.coach('Turn it until its gap reaches the glowing circle. Then it is free!');
  }

  private endHintCoach() {
    this.hintCoach = false;
    this.save.markSeen('hints');
    this.hud.coach(null);
  }

  /** A short vibration on phones, if the player allows it; at most one every BUZZ_GAP_MS. */
  private buzz(ms: number) {
    const now = performance.now();
    if (!this.save.settings.vibration || now - this.lastBuzz < BUZZ_GAP_MS) return;
    this.lastBuzz = now;
    navigator.vibrate?.(ms);
  }

  private fitView({ rings, bars = [] }: LevelDef, framed: boolean) {
    const xs = [...rings.flatMap((r) => [r.cx - r.r - r.tube, r.cx + r.r + r.tube]), ...bars.flatMap((b) => b.points.map((p) => p[0]))];
    const ys = [...rings.flatMap((r) => [r.cy - r.r - r.tube, r.cy + r.r + r.tube]), ...bars.flatMap((b) => b.points.map((p) => p[1]))];
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    this.view.fit((minX + maxX) / 2, (minY + maxY) / 2, ((maxX - minX) / 2) * VIEW_MARGIN, ((maxY - minY) / 2) * VIEW_MARGIN, () => this.hud.boardInsets(framed));
  }
}
