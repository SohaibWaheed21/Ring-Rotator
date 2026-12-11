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
import { angDelta, angDist } from '../engine/angles';

const TICK_ANGLE = 0.22; // radians of turning per tick sound
const TICK_SLIDE = 18;   // world units of rod sliding per tick sound
const BUZZ_GAP_MS = 250; // a locked ring reports on every drag step; buzz once, not continuously
const VIEW_MARGIN = 1.03; // a little room around the board, inside the space the top bar and frame leave (every pixel counts on phones)
const HINTS_FROM = 4;    // level index (0-based) from which hints unlock: level 5 (the bulb shows locked before)
const BOMBS_FROM = 9;    // and bombs: level 10
const BOMB_GIFT = 2;     // bombs given when they unlock (hints: START_HINTS, usable from HINTS_FROM)
const HINT_SEARCH_MS = 8000; // longest the off-plan hint search may run before giving up
const SWIPE_PX = 70;     // how far the tutorial hand swipes
const NEAR = 0.35;       // radians beyond its gap's edge at which the level 1 ring is "almost there"
const CHEER_MS = 3500;   // how long a tutorial's "well done" bubble stays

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
  // the walkthrough running, if any (level 1: turn a ring; level 5: use a hint; level 10: use a bomb); only its piece can move
  private tut?: { kind: 'turn'; ring: string; target: number; near: boolean } | { kind: 'hint'; move?: Move; left?: number } | { kind: 'bomb' };
  private clock = { ms: 0, from: null as number | null, started: false }; // the solve time: runs from the first move, paused while the tab is hidden or an ad plays
  private bombing = false;
  private won = false; // this run's win was shown: moves whose break animations end later must not win again // a bomb is in the air: the board takes no moves until it lands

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
        grab: (id) => {
          if (!this.movable(id)) return this.refuse(id);
          this.board?.highlight(id, true); this.view.invalidate(); this.sound.play('grab'); this.tutorialGrab(id);
        },
        rotate: (id, delta) => {
          if (this.bombing || !this.movable(id)) return;
          void this.apply(id, e().rotateBy(id, delta), Math.abs(delta) / TICK_ANGLE);
          this.tutorialMoved(id);
        },
        slide: (id, delta) => {
          if (this.bombing || !this.movable(id)) return;
          void this.apply(id, e().slideBy(id, delta), Math.abs(delta) / TICK_SLIDE);
          this.tutorialMoved(id);
        },
        release: (id) => { this.board?.highlight(id, false); this.view.invalidate(); this.tutorialRelease(id); },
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
    hud.onBomb = () => this.bomb();
    hud.onCoachTap = () => { if (!this.tut) hud.coach(null); }; // a tutorial's bubble stays until the player does the step
    hud.onWatchAd = async (kind) => {
      if (!platform.rewardedAds) return hud.toast("This website doesn't allow ads"); // itch.io: nothing given
      platform.gameplayStop(); // portals pause the game and its sound around an ad
      this.pauseClock(true);
      this.sound.pause();
      const rewarded = await platform.showRewardedAd();
      this.sound.resume();
      this.pauseClock(false);
      platform.gameplayStart();
      if (!rewarded) return;
      if (kind === 'bomb') { save.addBombs(1); void this.bomb(); return; } // spend it right away: that is what the player asked for
      save.addHints(1);
      this.hint();
    };
    hud.onSetting = (key, on) => {
      save.setSetting(key, on);
      this.sound.setEnabled(save.settings.sound, save.settings.music);
    };
    hud.onButton = () => this.sound.play('click');
    hud.onGust = (kind) => this.sound.gust(kind);
    this.sound.setEnabled(save.settings.sound, save.settings.music);
    // Browsers allow audio only after a gesture; on phones a touch counts only when the finger lifts (pointerup/touchend), not on pointerdown.
    document.addEventListener('visibilitychange', () => this.pauseClock(document.hidden));
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, () => this.sound.unlock(), true);
    hud.onReset = () => {
      save.resetProgress();
      hud.setHints(save.hints);
      hud.setBombs(save.bombs);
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
    if (index >= BOMBS_FROM && !this.save.hasSeen('bomb-gift')) { this.save.markSeen('bomb-gift'); this.save.addBombs(BOMB_GIFT); } // the unlock gift, once
    this.hud.setBombs(this.save.bombs);
    this.hud.hideComplete();
    this.fitView(level, !!theme.frame);
    this.sound.setMood('play');
    this.bombing = false;
    this.won = false;
    this.clock = { ms: 0, from: null, started: false };
    this.hud.lockTool('hint', index < HINTS_FROM, index >= HINTS_FROM && !this.save.hasSeen('hints'));
    this.hud.lockTool('bomb', index < BOMBS_FROM, index >= BOMBS_FROM && !this.save.hasSeen('bombs'));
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

  /** Fan a move's events out to the board, score, HUD and save. `bombed`: the ring a bomb destroyed (breaks in place, scores nothing). */
  private async apply(id: string, res: MoveResult, ticks = 0, bombed?: string) {
    this.view.invalidate();
    if (!this.clock.started) { this.clock.started = true; this.runClock(true); }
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
    const total = this.level.rings.length + (this.level.bars?.length ?? 0);
    this.sound.setProgress(1 - this.engine.state.present.size / total); // the music opens up as the board empties

    this.hud.setScore(this.score.addMove(departed.length - (bombed ? 1 : 0)));
    const run = this.run;
    await Promise.all(departed.map((d, k) => this.board!.depart(d, (at) => { // cascades climb in pitch
      this.sound.shatter(k + 1);
      if (at) this.poof(at.x, at.y, at.r);
    }, d === bombed)));
    if (run === this.run && this.engine.isComplete() && !this.won) {
      this.won = true;
      await Promise.all(this.engine.presentBars().map((b) => this.board!.depart(b, () => this.sound.shatter()))); // leftover bars shatter too
      if (run !== this.run) return;
      this.platform.gameplayStop();
      this.sound.setMood('win');
      const best = this.save.best(this.level.id), bestTime = this.save.bestTime(this.level.id);
      this.runClock(false);
      const { hints, bombs } = this.save.complete(this.level.id, this.score.total, this.clock.ms);
      this.hud.setHints(this.save.hints);
      this.hud.setBombs(this.save.bombs);
      const hasNext = this.index < this.levels.length - 1;
      const theme = themeFor(this.index);
      this.sound.play('complete');
      setTimeout(() => { if (run === this.run && hasNext) this.prepare(this.index + 1); }, 900); // build the next level while the player celebrates (after the last shards)
      this.hud.showComplete({
        level: `Level ${this.index + 1} · ${this.level.title ?? this.level.id}`,
        score: this.score.total,
        best,
        time: this.clock.ms,
        bestTime,
        hasNext,
        unlocked: hasNext && (this.index + 1) % CHAPTER === 0 ? `Chapter ${(this.index + 1) / CHAPTER + 1}` : undefined,
        hints,
        bombs,
        colors: ['c1', 'c2', 'c3', 'c4', 'c5'].map((k) => theme.colors[k]),
        step: this.index % CHAPTER,
        steps: CHAPTER,
      });
    }
  }

  /** Show the next useful move; costs a hint only when one is found. Out of hints: offer an ad. */
  private async hint() {
    if (!this.board || this.engine.isComplete() || this.hintSearch) return;
    if (this.index < HINTS_FROM) return this.hud.toast(`Hints unlock at level ${HINTS_FROM + 1}!`);
    if (this.tut?.kind === 'bomb' || this.tut?.kind === 'turn') return this.nudge();
    if (this.tut?.kind === 'hint') { // the tutorial's hint: free, and it stays until the player follows it
      if (this.tut.move) return this.nudge();
      const move = nextHint(this.engine, this.level.meta?.solution ?? []);
      if (!move) { this.tut = undefined; this.save.markSeen('hints'); this.hud.coach(null); return; } // off the plan (cannot happen at the start): just let them play
      this.tut.move = move;
      this.board.hint(move, true);
      this.sound.play('hint');
      this.hud.coach('bar' in move ? 'This hint is free! Slide the glowing rod as far as it goes' : 'This hint is free! Turn the glowing ring until its gap reaches the circle');
      return;
    }
    if (this.save.hints < 1) return this.hud.showAdOffer('hint');
    const move = nextHint(this.engine, this.level.meta?.solution ?? []) ?? (await this.searchHint());
    if (move === undefined) return; // the board changed while searching: that hint is stale
    if (!move) return this.hud.toast('No hint from here. Try restarting!');
    this.save.useHint();
    this.hud.setHints(this.save.hints);
    this.board!.hint(move);
    this.sound.play('hint');
    this.hud.toast('bar' in move ? 'Slide the glowing rod' : 'Turn the glowing ring until its gap reaches the circle');
  }

  /**
   * A bomb destroys a random ring: the ring glows and shakes, the bomb flies from its button onto it,
   * and the blast breaks it where it is (rings that only it held leave too). It can win the level.
   */
  private async bomb() {
    if (!this.board || this.engine.isComplete() || this.bombing) return;
    if (this.index < BOMBS_FROM) return this.hud.toast(`Bombs unlock at level ${BOMBS_FROM + 1}!`);
    if (this.tut && this.tut.kind !== 'bomb') return this.nudge();
    if (!this.save.useBomb()) return this.hud.showAdOffer('bomb');
    const taught = this.tut?.kind === 'bomb';
    if (taught) this.hud.coach(null);
    this.hud.setBombs(this.save.bombs);
    const rings = [...this.engine.state.present].filter((id) => this.engine.rings.has(id));
    const id = rings[Math.floor(Math.random() * rings.length)], def = this.engine.rings.get(id)!;
    const run = this.run;
    this.bombing = true;
    this.board.highlight(id, true); // the target: glowing and shaking while the bomb is in the air
    this.board.shake(id);
    this.view.invalidate();
    this.sound.play('drop');
    const [x, y] = this.view.toScreen(def.cx, def.cy), [ex, ey] = this.view.toScreen(def.cx + def.r, def.cy);
    await this.hud.dropBomb(x, y);
    if (run !== this.run) return; // restarted or left mid-flight (the bomb is spent)
    this.bombing = false;
    this.sound.play('boom');
    this.buzz(120);
    this.hud.explode(x, y, Math.hypot(ex - x, ey - y));
    if (taught) {
      this.tut = undefined;
      this.save.markSeen('bombs');
      this.cheer(`Boom! ${this.save.bombs} bomb${this.save.bombs === 1 ? '' : 's'} left. Every 10 levels earns another.`);
    }
    await this.apply(id, this.engine.destroy(id), 0, id);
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
   * Tutorials: the player must do each step before the rest of the board moves. Level 1: a hand
   * swipes on the ring to turn, the hint marker shows where its gap must go. Level 5: a hand taps the
   * bulb, a free hint, follow it. Level 10: a hand taps the bomb. Hint and bomb ones run until done once.
   */
  private coachLevel(index: number, level: LevelDef) {
    this.tut = undefined;
    this.hud.coach(null);
    const first = level.meta?.solution?.[0];
    if (index === 0 && first && 'ring' in first) {
      this.tut = { kind: 'turn', ring: first.ring, target: first.gapAngle, near: false };
      this.board!.hint(first, true);
      this.showSwipe('Drag the glowing ring to turn it');
    } else if (index >= HINTS_FROM && !this.save.hasSeen('hints')) {
      this.tut = { kind: 'hint' };
      this.hud.coach('Hints unlocked! Tap the bulb to see a good move.', { toTool: 'hint', tap: true });
    } else if (index >= BOMBS_FROM && !this.save.hasSeen('bombs')) {
      this.tut = { kind: 'bomb' };
      this.hud.coach(`Bombs unlocked! You have ${this.save.bombs} free. Tap the bomb to blow up a ring!`, { toTool: 'bomb', tap: true });
    }
  }

  /** Level 1: the hand swipes along the tutorial ring, the way it turns towards its target. */
  private showSwipe(text: string) {
    if (this.tut?.kind !== 'turn') return;
    const id = this.tut.ring, def = this.engine.rings.get(id)!, a = this.engine.state.gapAngle[id] + Math.PI / 2; // a quarter turn from the gap: on the tube, clear of the target marker
    const turn = Math.sign(angDelta(this.engine.state.gapAngle[id], this.tut.target)) || 1;
    // shortcut: the hand is placed when shown; after a window resize it points beside the ring until the player grabs it
    const at = (t: number) => this.view.toScreen(def.cx + def.r * Math.cos(t), def.cy + def.r * Math.sin(t));
    const [x, y] = at(a), [x2, y2] = at(a + turn * 0.2), len = Math.hypot(x2 - x, y2 - y) || 1; // along the tube, on screen (the view may be turned)
    this.hud.coach(text, { hand: { x, y, dx: ((x2 - x) / len) * SWIPE_PX, dy: ((y2 - y) / len) * SWIPE_PX } });
  }

  /** Is this piece allowed to move? During a tutorial only its piece is (none until the hint or bomb is tapped). */
  private movable(id: string) {
    const t = this.tut;
    if (!t) return true;
    if (t.kind === 'turn') return id === t.ring;
    if (t.kind === 'hint') return !!t.move && id === ('bar' in t.move ? t.move.bar : t.move.ring);
    return false;
  }

  /** The player grabbed a piece the tutorial keeps still: it shakes, and the bubble wiggles. */
  private refuse(id: string) {
    this.board?.shake(id);
    this.view.invalidate();
    this.buzz(15);
    this.sound.play('locked');
    this.nudge();
  }

  private nudge() { this.hud.nudgeCoach(); }

  /** A bright bubble that says well done, then goes away. */
  private cheer(text: string) {
    this.hud.coach(text, { cheer: true });
    const run = this.run;
    setTimeout(() => { if (run === this.run && !this.tut) this.hud.coach(null); }, CHEER_MS);
  }

  private tutorialGrab(id: string) {
    if (this.tut?.kind === 'turn' && id === this.tut.ring) this.hud.coach('Turn it until its gap reaches the glowing circle');
  }

  /** The tutorial piece moved: did it get there? */
  private tutorialMoved(id: string) {
    const t = this.tut, e = this.engine, gone = !e.state.present.has(id);
    if (t?.kind === 'turn' && id === t.ring) {
      if (gone) {
        this.tut = undefined;
        this.cheer('Nice! A ring slides free when its gap reaches the pin holding it.');
      } else if (!t.near && angDist(e.state.gapAngle[id], t.target) < (e.rings.get(id)!.gapHalf ?? 0) + NEAR) { // it frees once the pin fits in the gap, well before the gap's middle gets there
        t.near = true;
        this.hud.coach('Almost there!');
      }
    } else if (t?.kind === 'hint' && t.move) {
      const m = t.move, d = 'bar' in m ? m.offset - e.state.offset[m.bar] : angDelta(e.state.gapAngle[m.ring], m.gapAngle);
      const crossed = Math.sign(d) !== Math.sign(t.left ?? d) && ('bar' in m || Math.abs(d) < 1); // a fast drag can jump past the target in one step (a ring's d also flips sign half a turn away)
      t.left = d;
      if (!gone && !crossed && Math.abs(d) > ('bar' in m ? 2 : 0.05)) return;
      this.tut = undefined;
      this.board!.endHint();
      this.save.markSeen('hints');
      this.cheer(`That's it! You have ${this.save.hints} hint${this.save.hints === 1 ? '' : 's'}. Finishing levels earns more.`);
    }
  }

  /** Let go of the level 1 ring before it was free: show the swipe again. */
  private tutorialRelease(id: string) {
    if (this.tut?.kind === 'turn' && id === this.tut.ring && this.engine.state.present.has(id)) this.showSwipe('Keep turning!');
  }

  /** A ring broke at world (x, y) with radius r: hand the HUD its spot on screen for the sky's cloud poof. */
  private poof(x: number, y: number, r: number) {
    const [sx, sy] = this.view.toScreen(x, y), [ex, ey] = this.view.toScreen(x + r, y);
    this.hud.poof(sx, sy, Math.hypot(ex - sx, ey - sy));
  }

  /** Start (true) or stop the solve clock, adding the time it ran. */
  private runClock(on: boolean) {
    const c = this.clock, now = performance.now();
    if (c.from !== null) c.ms += now - c.from;
    c.from = on ? now : null;
  }

  /** Pause or resume the solve clock (tab hidden, ad playing), only while a level is being solved. */
  private pauseClock(paused: boolean) {
    if (this.clock.started && this.engine && !this.engine.isComplete()) this.runClock(!paused);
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
