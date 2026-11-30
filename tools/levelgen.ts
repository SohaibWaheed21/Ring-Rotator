// Level generator and level-set builder (gameplan 10.2, 10.4). Dev only; run with
//   npm run gen:levels
// Writes src/levels/level-NNN.json (and level-NNN-b.json board variants), deterministically.
//
// Boards use the reference style: rings sit apart and every pin is a stub along the line between
// two centres. Levels 1-8 are hand-designed, one idea each. Levels 9-30 follow a sawtooth plan
// (peaks, then smaller "breather" levels) across layout templates: compact cluster, chain, block,
// flower, mirror-symmetric, and "nest" (a big ring with small rings pinned inside it). Links stay
// sparse (about one pin per ring, at most 4 owned by one ring); difficulty comes from order and
// setup moves (moves that free nothing yet). From level 12, stop rods (gameplan 6.3b) join: a rod
// runs between two neighbouring rings through both gaps and can only come out once one of them has
// left. Each generated level ships two board variants of similar difficulty. Every board records
// its shortest solution and difficulty in `meta`.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { Engine } from '../src/engine/Engine.ts';
import { lintLevel } from '../src/engine/lint.ts';
import { solve } from '../src/engine/solver.ts';
import { playAll, playMove } from '../src/engine/replay.ts';
import { angDist, wrap } from '../src/engine/angles.ts';
import { GAP_HALF, PIN_HALF_WIDTH } from '../src/engine/config.ts';
import type { BarDef, LevelDef, PinDef, RingDef } from '../src/engine/types.ts';

// ---- geometry ----
const R = 80;                 // normal ring radius
const TUBE = 12;
const STUB = 45;              // pin stub length between neighbours (rings 21 units apart)
const SPACING = 2 * R + STUB; // neighbour centre distance on the hex grid
const BIG_R = 240;            // the big ring in "nest" boards
const BIG_TUBE = 14;
const BIG_GAP = 0.5;          // a big ring's gap, in radians (the normal one would be a huge hole)
const MAX_OWNED = 4;          // no ring owns more pins than this (reference hubs own at most 4)
const ROD_WIDTH = 6;          // stop rod half thickness
const ROD_REACH = 0.4;        // how far past each ring's centre a rod reaches (fraction of the radius)
const PALETTE_KEYS = ['c1', 'c2', 'c3', 'c4', 'c5'];
const HEX: [number, number][] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // axial neighbours

type Cell = [q: number, r: number];
interface RingSpec { x: number; y: number; r?: number; closed?: boolean; color?: string; } // color: a picture board's own colour
export interface Spec { title: string; rings: RingSpec[]; pins: [owner: number, held: number][]; rods?: [number, number][]; }
interface Board { rings: RingSpec[]; edges: [number, number][]; } // positions + pairs that may share a pin

const idOf = (i: number) => String.fromCharCode(97 + i);
const round = (x: number) => Math.round(x * 1e4) / 1e4;
const hexXY = ([q, r]: Cell): [number, number] => [SPACING * (q + r / 2), SPACING * (r * Math.sqrt(3)) / 2];
const isNeighbour = (a: Cell, b: Cell) => HEX.some(([dq, dr]) => a[0] + dq === b[0] && a[1] + dr === b[1]);
const has = (cells: Cell[], c: Cell) => cells.some((d) => d[0] === c[0] && d[1] === c[1]);

/** Small seeded PRNG (mulberry32), so the same command always produces the same levels. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates with our seeded rand (a random sort comparator would depend on the JS engine). */
function shuffle<T>(a: T[], rand: () => number) {
  for (let k = a.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
}

/** A hex-grid board: ring per cell, pins allowed between grid neighbours. */
function hexBoard(cells: Cell[]): Board {
  const edges: [number, number][] = [];
  cells.forEach((a, i) => cells.forEach((b, j) => j > i && isNeighbour(a, b) && edges.push([i, j])));
  return { rings: cells.map((c) => ({ x: hexXY(c)[0], y: hexXY(c)[1] })), edges };
}

/** Hand-written hex spec (tutorial levels). */
const hex = (title: string, cells: Cell[], pins: [number, number][], closed: number[] = []): Spec =>
  ({ title, rings: hexBoard(cells).rings.map((r, i) => ({ ...r, closed: closed.includes(i) })), pins });

// ---- layout templates (each returns a connected board of about n rings) ----

function grow(cells: Cell[], n: number, rand: () => number, ok: (c: Cell) => boolean = () => true) {
  while (cells.length < n) {
    const [q, r] = cells[Math.floor(rand() * cells.length)];
    const [dq, dr] = HEX[Math.floor(rand() * 6)];
    const c: Cell = [q + dq, r + dr];
    const touching = cells.filter((d) => isNeighbour(c, d)).length;
    if (!has(cells, c) && ok(c) && rand() < 0.35 + 0.2 * touching) cells.push(c); // favour compact shapes
  }
  return cells;
}

const TEMPLATES = {
  cluster: (n: number, rand: () => number) => hexBoard(grow([[0, 0]], n, rand)),

  /** A fixed picture: a flower (centre and six petals) on a short stem with two leaves (10 rings; n ignored). */
  sunflower(_n: number, _rand: () => number) {
    const b = hexBoard([[0, 0], [1, 0], [-1, 0], [0, 1], [-1, 1], [1, -1], [0, -1], [1, -2], [1, -3], [2, -3]]);
    // orange centre, petals alternating yellow and pink (same-coloured neighbours would hide who owns a pin), orange stem, green leaves
    const colors = ['c1', 'c5', 'c3', 'c3', 'c5', 'c3', 'c5', 'c1', 'c2', 'c2']; // petals in cell order alternate going round; orange stem
    b.rings.forEach((r, i) => (r.color = colors[i]));
    b.edges = b.edges.filter(([i, j]) => !(i === 8 && j === 9)); // the two green leaves never share a pin
    return b;
  },

  chain(n: number, rand: () => number) {
    for (;;) { // self-avoiding walk that prefers to keep its heading; restart if it boxes itself in
      const cells: Cell[] = [[0, 0]];
      let dir = Math.floor(rand() * 6);
      while (cells.length < n) {
        const gentle = shuffle([1, -1], rand); // mostly straight on, gentle turns, sharp turns only when boxed in
        const turns = (rand() < 0.6 ? [0, ...gentle] : [...gentle, 0]).concat(shuffle([2, -2], rand)).map((t) => (dir + t + 6) % 6);
        const [q, r] = cells[cells.length - 1];
        const next = turns.find((d) => !has(cells, [q + HEX[d][0], r + HEX[d][1]]));
        if (next === undefined) break;
        dir = next;
        cells.push([q + HEX[dir][0], r + HEX[dir][1]]);
      }
      if (cells.length === n) return hexBoard(cells);
    }
  },

  block(n: number) { // rows of 2 or 3, stacked into a rectangle
    const w = n <= 8 ? 2 : 3;
    return hexBoard(Array.from({ length: n }, (_, i): Cell => [(i % w) - Math.floor(Math.floor(i / w) / 2), Math.floor(i / w)]));
  },

  flower: (n: number, rand: () => number) => hexBoard(grow([[0, 0] as Cell, ...HEX.map(([q, r]): Cell => [q, r])].slice(0, n), n, rand)),

  symmetric(n: number, rand: () => number) { // grow the right half, mirror it across the vertical axis
    const mirror = ([q, r]: Cell): Cell => [-q - r, r];
    const cells: Cell[] = [[0, 0]];
    while (cells.length < n) {
      const [q, r] = cells[Math.floor(rand() * cells.length)];
      const [dq, dr] = HEX[Math.floor(rand() * 6)];
      const c: Cell = [q + dq, r + dr];
      if (has(cells, c) || 2 * c[0] + c[1] < 0 || rand() > 0.5) continue; // right half only (x >= 0)
      cells.push(c);
      if (!has(cells, mirror(c))) cells.push(mirror(c));
    }
    return hexBoard(cells);
  },

  nest(n: number, rand: () => number): Board { // a big ring, 2-3 small rings inside it, spokes outside
    const inner = n >= 8 ? 3 : 2;
    const at = (d: number, a: number): RingSpec => ({ x: d * Math.cos(a), y: d * Math.sin(a) });
    const rings: RingSpec[] = [{ x: 0, y: 0, r: BIG_R }];
    for (let k = 0; k < inner; k++) rings.push(inner === 2 ? at(105, k * Math.PI) : at(120, Math.PI / 2 + (k * 2 * Math.PI) / 3));
    const spokes = shuffle([270, 210, 330, 150, 30, 90], rand).slice(0, n - 1 - inner);
    for (const deg of spokes) rings.push(at(BIG_R + R + STUB, (deg * Math.PI) / 180));
    const edges: [number, number][] = [];
    for (let i = 1; i < rings.length; i++) edges.push([0, i]);                              // every ring meets the big one
    for (let i = 1; i <= inner; i++) for (let j = i + 1; j <= inner; j++) edges.push([i, j]); // inner rings meet each other
    return { rings, edges };
  },
};
type Shape = keyof typeof TEMPLATES;

/** Pins along a board's edges: a spanning tree plus a few extras, random direction, a few closed rings. */
function randomSpec(shape: Shape, n: number, closed: number, extra: number, rods: number, rand: () => number, title: string): Spec | null {
  const { rings, edges } = TEMPLATES[shape](n, rand);
  const inTree = new Set([0]);
  const chosen: [number, number][] = [];
  while (inTree.size < rings.length) {
    const options = edges.filter(([a, b]) => inTree.has(a) !== inTree.has(b));
    const e = options[Math.floor(rand() * options.length)];
    chosen.push(e);
    inTree.add(e[0]).add(e[1]);
  }
  for (const e of edges) if (!chosen.includes(e) && rand() < extra) chosen.push(e);

  // Closed rings only own pins, so two closed rings may not share a pin.
  const closedSet = new Set<number>();
  for (const i of shuffle([...rings.keys()], rand)) {
    if (closedSet.size >= closed) break;
    if (!chosen.some(([a, b]) => (a === i && closedSet.has(b)) || (b === i && closedSet.has(a)))) closedSet.add(i);
  }
  const pins = chosen.map(([a, b]): [number, number] =>
    closedSet.has(a) ? [a, b] : closedSet.has(b) ? [b, a] : rand() < 0.5 ? [a, b] : [b, a]);
  if (rings.some((_, i) => pins.filter(([o]) => o === i).length > MAX_OWNED)) return null;

  // Stop rods between neighbours that share no pin; both open, each ring used by one rod at most.
  const used = new Set<number>();
  const rodPairs: [number, number][] = [];
  for (const [a, b] of shuffle(edges.filter((e) => !chosen.includes(e)), rand)) {
    if (rodPairs.length >= rods) break;
    if (closedSet.has(a) || closedSet.has(b) || used.has(a) || used.has(b) || rings[a].r || rings[b].r) continue;
    rodPairs.push([a, b]);
    used.add(a).add(b);
  }
  if (rodPairs.length < rods) return null;
  return { title, rings: rings.map((r, i) => ({ ...r, closed: closedSet.has(i) })), pins, rods: rodPairs };
}

// ---- spec -> LevelDef ----

/** Where pin owner -> held touches the held ring, and the owner's stub (world angle, length). Rings may be side by side or nested. */
function pinGeometry(o: RingSpec & { r: number }, h: RingSpec & { r: number }) {
  const d = Math.hypot(h.x - o.x, h.y - o.y);
  const toward = Math.atan2(h.y - o.y, h.x - o.x);
  const [angle, len] =
    d + o.r < h.r ? [toward + Math.PI, h.r - d - o.r]   // owner inside held: stub points out to the held tube
    : d + h.r < o.r ? [toward, d + h.r - o.r]           // held inside owner: stub points inward (negative length)
    : [toward, d - h.r - o.r];                          // side by side: stub reaches the held ring's near side
  const end: [number, number] = [o.x + (o.r + len) * Math.cos(angle), o.y + (o.r + len) * Math.sin(angle)];
  return { angle, len, end };
}

/** Turn a spec into a LevelDef: colours, sizes, and initial gaps facing away from pins and neighbours. */
export function build(spec: Spec, id: string, rand = rng(1)): LevelDef {
  const specs = spec.rings.map((s) => ({ ...s, r: s.r ?? R }));
  const big = (i: number) => specs[i].r > 1.5 * R;
  const near = (i: number, j: number) => {
    const d = Math.hypot(specs[j].x - specs[i].x, specs[j].y - specs[i].y);
    const gap = Math.min(Math.abs(d - specs[i].r - specs[j].r), Math.abs(Math.abs(specs[i].r - specs[j].r) - d)); // side by side, or nested
    return i !== j && gap < STUB + 40;
  };
  const geo = spec.pins.map(([o, h]) => pinGeometry(specs[o], specs[h]));

  // Colours: greedy so that neighbouring rings differ.
  const color: string[] = [];
  specs.forEach((_, i) => {
    const used = new Set(specs.map((__, j) => (j < i && near(i, j) ? color[j] : '')));
    const order = PALETTE_KEYS.map((_, n) => PALETTE_KEYS[(n + i) % PALETTE_KEYS.length]); // rotate the start for variety
    color[i] = specs[i].color ?? order.find((k) => !used.has(k)) ?? order[0];
  });

  // A ring with a rod through it starts with its gap facing along the rod, toward its partner.
  const rodGap = new Map<number, number>();
  for (const [a, b] of spec.rods ?? []) {
    rodGap.set(a, Math.atan2(specs[b].y - specs[a].y, specs[b].x - specs[a].x));
    rodGap.set(b, Math.atan2(specs[a].y - specs[b].y, specs[a].x - specs[b].x));
  }

  // Gap: of 48 directions, the one furthest from this ring's pins (and, less strongly, its neighbours).
  const rings: RingDef[] = specs.map((s, i) => {
    const gapHalf = s.closed ? null : big(i) ? BIG_GAP : GAP_HALF;
    const window = (gapHalf ?? 0) - PIN_HALF_WIDTH;
    const pinDirs = spec.pins.flatMap(([o, h], k) => (o === i || h === i ? [Math.atan2(geo[k].end[1] - s.y, geo[k].end[0] - s.x)] : []));
    const nearDirs = specs.flatMap((t, j) => (near(i, j) ? [Math.atan2(t.y - s.y, t.x - s.x)] : []));
    let best = 0, bestScore = -Infinity;
    for (let k = 0; k < 48 && gapHalf !== null; k++) {
      const a = (k * Math.PI) / 24;
      const fromPins = Math.min(Math.PI, ...pinDirs.map((d) => angDist(a, d)));
      const fromNear = Math.min(Math.PI, ...nearDirs.map((d) => angDist(a, d)));
      const score = fromPins + 0.3 * fromNear + 0.05 * rand() - (fromPins <= window + 0.15 ? 10 : 0);
      if (score > bestScore) [best, bestScore] = [a, score];
    }
    if (rodGap.has(i)) best = rodGap.get(i)!;
    return { id: idOf(i), cx: round(s.x), cy: round(s.y), r: s.r, tube: big(i) ? BIG_TUBE : TUBE, gapHalf, gapAngle: round(wrap(best)), color: color[i] };
  });

  const pins: PinDef[] = spec.pins.map(([o, h], k) => ({
    id: `p${idOf(o)}${idOf(h)}`, owner: idOf(o), held: idOf(h), halfWidth: PIN_HALF_WIDTH,
    attach: round(wrap(geo[k].angle - rings[o].gapAngle)), len: round(geo[k].len),
  }));
  // Rods: from past one centre, through both gaps, to past the other; one clamp in the space between.
  const bars: BarDef[] = (spec.rods ?? []).map(([a, b], k) => {
    const A = specs[a], B = specs[b];
    const d = Math.hypot(B.x - A.x, B.y - A.y);
    const ux = (B.x - A.x) / d, uy = (B.y - A.y) / d;
    const reach = ROD_REACH * R;
    return {
      id: `S${k + 1}`, width: ROD_WIDTH, axis: round(Math.atan2(uy, ux)), color: 'rod',
      points: [[round(A.x - ux * reach), round(A.y - uy * reach)], [round(B.x + ux * reach), round(B.y + uy * reach)]],
      clamps: [[round((A.x + B.x) / 2), round((A.y + B.y) / 2)]],
    };
  });
  return { schema: 1, id, title: spec.title, rings, pins, ...(bars.length ? { bars } : {}) };
}

// ---- rating ----


export interface Rated { level: LevelDef; moves: number; setup: number; cascade: number; explored: number; locked: number; difficulty: number; }

/**
 * Lint + solve; null if not playable. Difficulty blends solution length, setup moves (moves that
 * free nothing yet: the player must plan ahead), rings locked at the start, and search size.
 */
export function rate(level: LevelDef): Rated | null {
  const { errors, warnings } = lintLevel(level, { skipSolver: true }); // solved just below
  if (errors.length || warnings.length) return null;
  const { solution, explored } = solve(level, 40_000, { slack: 0 }); // fast search without pin sliding; playable boards need far less
  if (!solution || !playAll(new Engine(level), solution)) return null; // must also work with sliding
  const e = new Engine(level);
  const locked = level.rings.filter((r) => !e.canRotate(r.id)).length;
  let cascade = 0; // the most rings leaving in a single move (a chain reaction)
  const setup = solution.filter((m) => { // moves after which nothing has left the board yet
    const before = e.state.present.size;
    playMove(e, m);
    cascade = Math.max(cascade, before - e.state.present.size);
    return e.state.present.size === before;
  }).length;
  const difficulty = round(solution.length + 0.7 * setup + 0.5 * locked + 0.5 * Math.log2(explored + 1));
  level.meta = { difficulty: +difficulty.toFixed(1), solution: solution.map((m) => ('bar' in m ? { bar: m.bar, offset: round(m.offset) } : { ring: m.ring, gapAngle: round(m.gapAngle) })) };
  return { level, moves: solution.length, setup, cascade, explored, locked, difficulty };
}

// ---- the shipped set ----

/** Levels 1-2: ten-second tutorials (turn a ring free; a chain, so order matters). */
const TUTORIAL: Spec[] = [
  hex('First Turn', [[0, 0], [1, 0]], [[0, 1]]),                                               // turn the held ring
  hex('First Links', [[0, 0], [0, 1], [1, 1]], [[1, 0], [2, 1]]),                              // a chain: order matters
];

/**
 * Levels 3-30, a sawtooth: ring count climbs, then a breather after each peak. `pick` is where in the
 * candidate pool (sorted by difficulty) to take the board: breathers easy, peaks hard.
 * Levels 3-10 are the hook (2026-11-30 redesign, patterns from the reference analysis): one idea
 * every level or two, a steep climb, a chain-reaction breather, rods from level 8, a flower finale.
 * A `Goal` filters candidates: at least `setup` planning moves (moves that free nothing yet), a chain
 * reaction of at least `cascade` rings in one move, and difficulty inside `diff`.
 */
interface Goal { setup?: number; cascade?: number; moves?: number; diff?: [number, number]; }
const meets = (r: Rated, g: Goal) => r.setup >= (g.setup ?? 0) && r.cascade >= (g.cascade ?? 0) && r.moves >= (g.moves ?? 0)
  && (!g.diff || (r.difficulty >= g.diff[0] && r.difficulty <= g.diff[1]));
type Kind = 'breather' | 'normal' | 'peak';
const PICK: Record<Kind, number> = { breather: 0.25, normal: 0.55, peak: 0.85 };
const SLOTS: [title: string, n: number, shape: Shape, closed: number, kind: Kind, rods: number, goal?: Goal][] = [
  ['Two Hands', 4, 'cluster', 0, 'normal', 0, { moves: 3, diff: [4.5, 6] }],                     // 3: a ring held twice
  ['Solid Ring', 5, 'cluster', 1, 'normal', 0, { moves: 3, diff: [6, 7.5] }],                    // 4: a closed ring holding others
  ['Think Ahead', 6, 'cluster', 0, 'normal', 0, { setup: 1, diff: [7.5, 9.5] }],                   // 5: first real puzzle, plan a move ahead
  ['Chain Reaction', 6, 'flower', 0, 'breather', 0, { cascade: 3, diff: [6, 8.5] }],             // 6: breather, one move frees three or more
  ['Hub', 7, 'symmetric', 1, 'normal', 0, { setup: 2, diff: [9.5, 11.5] }],                      // 7: symmetric board round a closed hub
  ['First Rod', 5, 'block', 0, 'breather', 1, { diff: [8, 10] }],                                // 8: stop rods debut on a small board
  ['End Caps', 8, 'cluster', 2, 'normal', 1, { setup: 1, diff: [11, 13] }],                      // 9: closed end caps plus a rod
  ['Sunflower', 10, 'sunflower', 1, 'peak', 0, { setup: 1, cascade: 3, diff: [13, 15.5] }],     // 10: chapter finale, a picture board, ends in a cascade
  // 11-15: chapter 2 opens a step above levels 6-10 and climbs to a peak (2026-11-30, after the hook redesign)
  ['Keystone', 8, 'flower', 1, 'normal', 0, { setup: 1, diff: [11.5, 13] }],
  ['Orbit', 6, 'block', 0, 'normal', 1, { setup: 1, diff: [12, 13.5] }],
  ['Weave', 8, 'flower', 1, 'normal', 0, { setup: 2, diff: [13, 14.5] }], // compact: a wide symmetric strip drew the rings too small
  ['Clockwork', 9, 'cluster', 1, 'peak', 2, { setup: 2, diff: [16, 18] }],
  ['Hinge', 7, 'nest', 0, 'breather', 0, { diff: [10, 12] }],               // the big-ring set piece debuts as a breather
  ['Ripple', 8, 'block', 1, 'normal', 1],
  ['Compass', 9, 'symmetric', 1, 'normal', 1],
  ['Lattice', 7, 'chain', 1, 'breather', 0],
  ['Spindle', 9, 'flower', 2, 'normal', 1],
  ['Anchor', 10, 'cluster', 2, 'peak', 2],
  ['Cascade', 8, 'nest', 1, 'breather', 0],
  ['Meridian', 10, 'block', 2, 'normal', 1],
  ['Gearbox', 11, 'symmetric', 2, 'normal', 2],
  ['Chain Mail', 8, 'cluster', 1, 'breather', 1],
  ['Pendulum', 11, 'flower', 2, 'normal', 1],
  ['Labyrinth', 12, 'chain', 2, 'peak', 0],
  ['Constellation', 9, 'nest', 2, 'breather', 0],
  ['Knot Garden', 12, 'symmetric', 2, 'normal', 2],
  ['Grand Orrery', 13, 'cluster', 3, 'normal', 2],
  ['Last Light', 14, 'block', 3, 'peak', 2],
];
const VARIANTS = 2;  // boards per generated level
const POOL = 24;     // candidates rated per slot

/** Each entry: the boards of one level (tutorial levels have one, generated levels VARIANTS). */
/** `only`: level numbers to generate (others come back empty); all when omitted. */
export function buildSet(only?: Set<number>): Rated[][] {
  const out: Rated[][] = TUTORIAL.map((spec, i) => {
    const level = build(spec, `o-${String(i + 1).padStart(3, '0')}`);
    const rated = rate(level);
    if (!rated) throw new Error(`Tutorial level ${i + 1} (${spec.title}): ${JSON.stringify(lintLevel(level))}`);
    return [rated];
  });
  SLOTS.forEach(([title, n, shape, closed, kind, rods, goal = {}]) => {
    const num = TUTORIAL.length + SLOTS.findIndex((s) => s[0] === title) + 1;
    if (only && !only.has(num)) return void out.push([]);
    const extra = 0.05 + (0.1 * Math.max(0, num - 9)) / 22; // sparse: about one pin per ring (same values as before for levels 9-30)
    const pool: Rated[] = [];
    for (let seed = 1; pool.length < POOL && seed < 4000; seed++) {
      const rand = rng(num * 10_000 + seed);
      const spec = randomSpec(shape, n, closed, extra, rods, rand, title);
      const rated = spec && rate(build(spec, `o-${String(num).padStart(3, '0')}`, rand));
      if (rated && meets(rated, goal) && (!rods || rated.level.meta?.solution?.some((m) => 'bar' in m))) pool.push(rated); // a rod nobody has to slide is scenery
    }
    if (pool.length < VARIANTS) throw new Error(`Not enough playable boards for level ${num} (${shape}, ${n} rings)`);
    pool.sort((a, b) => a.difficulty - b.difficulty);
    // Take boards next to the target in the pool (similar difficulty), skipping rotated or mirrored
    // copies of a board already taken (same structure and same search size).
    const sig = ({ level: l, moves, explored }: Rated) => JSON.stringify([moves, explored, l.rings.map((r) =>
      [r.r, r.gapHalf === null, l.pins.filter((p) => p.owner === r.id).length, l.pins.filter((p) => p.held === r.id).length]).sort()]);
    const target = Math.floor(PICK[kind] * pool.length);
    const order = [...pool.keys()].sort((i, j) => Math.abs(i - target) - Math.abs(j - target));
    const picked: Rated[] = [];
    for (const i of order) if (picked.length < VARIANTS && !picked.some((r) => sig(r) === sig(pool[i]))) picked.push(pool[i]);
    if (picked.length < VARIANTS) throw new Error(`Level ${num}: fewer than ${VARIANTS} distinct boards`);
    out.push(picked);
    console.error(`level ${num} (${shape}, ${n} rings, ${rods} rods): ${pool.length} playable candidates`); // progress
  });
  return out;
}

if (process.argv[1]?.endsWith('levelgen.ts')) {
  const nums = process.argv.slice(2).map(Number); // e.g. `node tools/levelgen.ts 12 14`: rebuild only those levels
  const set = buildSet(nums.length ? new Set(nums) : undefined);
  mkdirSync('src/levels', { recursive: true });
  for (const f of readdirSync('src/levels')) { // drop stale variants of the levels being rewritten
    const m = /^level-(\d+).*\.json$/.exec(f);
    if (m && set[+m[1] - 1]?.length) rmSync(`src/levels/${f}`);
  }
  set.forEach((boards, i) => boards.forEach(({ level, moves, setup, cascade, explored, locked, difficulty }, v) => {
    const file = `src/levels/level-${String(i + 1).padStart(3, '0')}${v ? `-${String.fromCharCode(97 + v)}` : ''}.json`;
    writeFileSync(file, JSON.stringify(level, null, 2) + '\n');
    console.log(`${file.padEnd(28)} ${level.title!.padEnd(14)} rings ${String(level.rings.length).padStart(2)}  pins ${String(level.pins.length).padStart(2)}  moves ${String(moves).padStart(2)}  setup ${setup}  cascade ${cascade}  locked ${String(locked).padStart(2)}  states ${String(explored).padStart(6)}  difficulty ${difficulty.toFixed(1)}`);
  }));
}
