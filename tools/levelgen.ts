// Level generator and level-set builder (gameplan 10.2, 10.4). Dev only; run with
//   npm run gen:levels
// Writes src/levels/level-001.json ... level-030.json, deterministically (seeded).
//
// Boards use the reference style: rings sit apart on a hexagonal grid, and every pin is a stub
// along the line between two neighbouring centres. Levels 1-8 are hand-designed specs, each
// teaching one idea. Levels 9-30 are generated: random connected boards, random pin directions,
// a few closed rings, kept only if lint and the solver pass, then picked by difficulty so the
// curve rises. Every level records its shortest solution and difficulty in `meta`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Engine } from '../src/engine/Engine.ts';
import { lintLevel } from '../src/engine/lint.ts';
import { solve } from '../src/engine/solver.ts';
import { angDist, wrap } from '../src/engine/angles.ts';
import { GAP_HALF, PIN_HALF_WIDTH } from '../src/engine/config.ts';
import type { LevelDef, PinDef, RingDef } from '../src/engine/types.ts';

// ---- board geometry ----
const R = 80;            // ring radius
const TUBE = 12;         // tube radius
const SPACING = 205;     // neighbour centre distance: rings 21 units apart, stubs 45 long
const PALETTE_KEYS = ['c1', 'c2', 'c3', 'c4', 'c5'];
const HEX: [number, number][] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // axial neighbours

type Cell = [q: number, r: number];
export interface Spec {
  title: string;
  cells: Cell[];               // ring i sits at cells[i]; ids are letters a, b, c, ...
  pins: [owner: number, held: number][];
  closed?: number[];           // rings with no gap (may own pins, never be held)
}

const idOf = (i: number) => String.fromCharCode(97 + i);
const xy = ([q, r]: Cell): [number, number] => [SPACING * (q + r / 2), SPACING * (r * Math.sqrt(3)) / 2];
const neighbours = (a: Cell, b: Cell) => HEX.some(([dq, dr]) => a[0] + dq === b[0] && a[1] + dr === b[1]);

/** Small seeded PRNG (mulberry32), so the same command always produces the same levels. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turn a spec into a LevelDef: positions, colours, initial gaps facing away from pins and neighbours. */
export function build(spec: Spec, id: string, rand = rng(1)): LevelDef {
  const pos = spec.cells.map(xy);
  const dirTo = (i: number, j: number) => Math.atan2(pos[j][1] - pos[i][1], pos[j][0] - pos[i][0]);

  // Colours: greedy so that touching rings differ.
  const color: string[] = [];
  spec.cells.forEach((c, i) => {
    const used = new Set(spec.cells.map((d, j) => (j < i && neighbours(c, d) ? color[j] : '')));
    const order = PALETTE_KEYS.map((_, n) => PALETTE_KEYS[(n + i) % PALETTE_KEYS.length]); // rotate the start for variety
    color[i] = order.find((k) => !used.has(k)) ?? order[0];
  });

  // Gap: of 24 directions, the one furthest from this ring's pins (and, less strongly, its neighbours).
  const window = GAP_HALF - PIN_HALF_WIDTH;
  const rings: RingDef[] = spec.cells.map((cell, i) => {
    const closed = spec.closed?.includes(i) ?? false;
    const pinDirs = spec.pins.filter(([o, h]) => o === i || h === i).map(([o, h]) => dirTo(i, o === i ? h : o));
    const nearDirs = spec.cells.flatMap((c, j) => (j !== i && neighbours(cell, c) ? [dirTo(i, j)] : []));
    let best = 0, bestScore = -Infinity;
    for (let k = 0; k < 24 && !closed; k++) {
      const a = (k * Math.PI) / 12;
      const fromPins = Math.min(Math.PI, ...pinDirs.map((d) => angDist(a, d)));
      const fromNear = Math.min(Math.PI, ...nearDirs.map((d) => angDist(a, d)));
      const score = fromPins + 0.3 * fromNear + 0.05 * rand() - (fromPins <= window + 0.15 ? 10 : 0);
      if (score > bestScore) [best, bestScore] = [a, score];
    }
    const [cx, cy] = pos[i];
    return { id: idOf(i), cx: round(cx), cy: round(cy), r: R, tube: TUBE, gapHalf: closed ? null : GAP_HALF, gapAngle: round(wrap(best)), color: color[i] };
  });

  const pins: PinDef[] = spec.pins.map(([o, h]) => ({
    id: `p${idOf(o)}${idOf(h)}`, owner: idOf(o), held: idOf(h), halfWidth: PIN_HALF_WIDTH,
    attach: round(wrap(dirTo(o, h) - rings[o].gapAngle)),
    len: SPACING - 2 * R,
  }));
  return { schema: 1, id, title: spec.title, rings, pins };
}

const round = (x: number) => Math.round(x * 1e4) / 1e4;

export interface Rated { level: LevelDef; moves: number; explored: number; locked: number; difficulty: number; }

/** Lint + solve; null if the level is not playable. Difficulty blends solution length, rings locked at the start, and search size. */
export function rate(level: LevelDef): Rated | null {
  const { errors, warnings } = lintLevel(level, { skipSolver: true }); // solved just below
  if (errors.length || warnings.length) return null;
  const { solution, explored } = solve(level);
  if (!solution) return null;
  const e = new Engine(level);
  const locked = level.rings.filter((r) => !e.canRotate(r.id)).length;
  const difficulty = round(solution.length + 0.5 * locked + 0.5 * Math.log2(explored + 1));
  level.meta = { difficulty: +difficulty.toFixed(1), solution: solution.map((m) => ({ ring: m.ring, gapAngle: round(m.gapAngle) })) };
  return { level, moves: solution.length, explored, locked, difficulty };
}

/** A random connected board of n rings with `closed` closed rings. */
export function randomSpec(n: number, closed: number, extraEdges: number, rand: () => number, title: string): Spec {
  const cells: Cell[] = [[0, 0]];
  while (cells.length < n) {
    const [q, r] = cells[Math.floor(rand() * cells.length)];
    const [dq, dr] = HEX[Math.floor(rand() * 6)];
    const c: Cell = [q + dq, r + dr];
    const touching = cells.filter((d) => neighbours(c, d)).length;
    if (!cells.some((d) => d[0] === c[0] && d[1] === c[1]) && rand() < 0.35 + 0.2 * touching) cells.push(c); // favour compact shapes
  }
  const edges: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (neighbours(cells[i], cells[j])) edges.push([i, j]);

  // Spanning tree (every ring is pinned to something) plus a few extra pins.
  const inTree = new Set([0]);
  const chosen: [number, number][] = [];
  while (inTree.size < n) {
    const options = edges.filter(([a, b]) => inTree.has(a) !== inTree.has(b));
    const e = options[Math.floor(rand() * options.length)];
    chosen.push(e);
    inTree.add(e[0]).add(e[1]);
  }
  for (const e of edges) if (!chosen.includes(e) && rand() < extraEdges) chosen.push(e);

  // Closed rings only own pins, so none of their neighbours on a pin may be closed too.
  const closedSet = new Set<number>();
  for (const i of [...Array(n).keys()].sort(() => rand() - 0.5)) {
    if (closedSet.size >= closed) break;
    if (chosen.some(([a, b]) => (a === i && closedSet.has(b)) || (b === i && closedSet.has(a)))) continue;
    closedSet.add(i);
  }
  const pins = chosen.map(([a, b]): [number, number] =>
    closedSet.has(a) ? [a, b] : closedSet.has(b) ? [b, a] : rand() < 0.5 ? [a, b] : [b, a]);
  return { title, cells, pins, closed: [...closedSet] };
}

// ---- the shipped set ----

/** Levels 1-8: one new idea each. */
const TUTORIAL: Spec[] = [
  { title: 'First Turn', cells: [[0, 0], [1, 0]], pins: [[0, 1]] },                                   // turn the held ring
  { title: 'First Links', cells: [[0, 0], [0, 1], [1, 1]], pins: [[1, 0], [2, 1]] },                  // a chain: order matters
  { title: 'Two Hands', cells: [[-1, 0], [0, 0], [1, 0]], pins: [[1, 0], [1, 2]] },                   // a ring holding two waits for both
  { title: 'Solid Ring', cells: [[0, 0], [1, 0], [1, 1]], pins: [[0, 1], [1, 2]], closed: [0] },      // a closed ring leaves when its pins clear
  { title: 'Double Clear', cells: [[0, 0], [1, 0], [0, 1], [-1, 1]], pins: [[1, 0], [2, 0], [3, 2]] }, // one gap can clear two pins
  { title: 'Two Ways', cells: [[-1, 0], [-2, 1], [0, 0], [1, 0], [1, 1]], pins: [[2, 0], [0, 1], [2, 3], [3, 4]], closed: [2] }, // two branches
  { title: 'Hold Tight', cells: [[0, 0], [1, 0], [1, -1], [0, 1], [-1, 1]], pins: [[0, 1], [0, 3], [2, 1], [3, 4]] }, // an owner that is also held
  { title: 'Crossroads', cells: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1]], pins: [[0, 1], [0, 2], [3, 0], [4, 0], [5, 4]], closed: [3] },
];

const TITLES = ['Tangle', 'Lantern', 'Keystone', 'Orbit', 'Weave', 'Clockwork', 'Hinge', 'Ripple', 'Compass', 'Lattice',
  'Spindle', 'Anchor', 'Cascade', 'Meridian', 'Gearbox', 'Chain Mail', 'Pendulum', 'Labyrinth', 'Constellation',
  'Knot Garden', 'Grand Orrery', 'Last Light'];

/** Generated slots: ring count, closed rings, extra-pin chance, and where in the candidate pool (by difficulty) to pick. */
const SLOTS = TITLES.map((title, k) => {
  const t = k / (TITLES.length - 1); // 0 .. 1 across levels 9-30
  return { title, n: Math.round(5 + 7 * t), closed: Math.round(2.5 * t), extra: 0.15 + 0.25 * t, pick: 0.35 + 0.55 * t };
});

export function buildSet(): Rated[] {
  const out: Rated[] = TUTORIAL.map((spec, i) => {
    const level = build(spec, `o-${String(i + 1).padStart(3, '0')}`);
    const rated = rate(level);
    if (!rated) throw new Error(`Tutorial level ${i + 1} (${spec.title}): ${JSON.stringify(lintLevel(level))}`);
    return rated;
  });
  SLOTS.forEach((slot, k) => {
    const num = TUTORIAL.length + k + 1;
    const pool: Rated[] = [];
    for (let seed = 1; pool.length < 30 && seed < 2000; seed++) {
      const rand = rng(num * 10_000 + seed);
      const level = build(randomSpec(slot.n, slot.closed, slot.extra, rand, slot.title), `o-${String(num).padStart(3, '0')}`, rand);
      const rated = rate(level);
      if (rated && rated.difficulty > out[out.length - 1].difficulty - 1) pool.push(rated);
    }
    if (!pool.length) throw new Error(`No playable board for level ${num}`);
    pool.sort((a, b) => a.difficulty - b.difficulty);
    out.push(pool[Math.min(pool.length - 1, Math.floor(slot.pick * pool.length))]);
  });
  return out;
}

if (process.argv[1]?.endsWith('levelgen.ts')) {
  const set = buildSet();
  mkdirSync('src/levels', { recursive: true });
  set.forEach(({ level, moves, explored, locked, difficulty }, i) => {
    const file = `src/levels/level-${String(i + 1).padStart(3, '0')}.json`;
    writeFileSync(file, JSON.stringify(level, null, 2) + '\n');
    console.log(`${file}  ${level.title!.padEnd(14)} rings ${String(level.rings.length).padStart(2)}  moves ${String(moves).padStart(2)}  locked ${locked}  states ${String(explored).padStart(6)}  difficulty ${difficulty.toFixed(1)}`);
  });
}
