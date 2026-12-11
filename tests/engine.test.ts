// Engine rule tests (gameplan 6.3, 6.4) and golden replays G1 and G3 (6.7), on our own boards.
// Departures inside one move are compared as sorted lists (order within a move is not significant).
import { describe, expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { G1, G3, contactOf, pinToward, ring, turn } from './boards';
import { angDist } from '../src/engine/angles';
import type { LevelDef } from '../src/engine/types';

describe('golden replays', () => {
  test('G1: turning ring 2 onto the pin frees both rings in one move', () => {
    const e = new Engine(G1);
    expect(turn(e, '2', contactOf(G1, 'p'), 1)).toEqual(['1', '2']);
    expect(e.isComplete()).toBe(true);
  });

  test('G3: guide walkthrough departs [4], [3], [1, 2]', () => {
    const e = new Engine(G3);
    expect(turn(e, '4', contactOf(G3, 'b'), 1)).toEqual(['4']);
    expect(turn(e, '1', contactOf(G3, 'a'), -1)).toEqual(['3']);
    expect(turn(e, '1', contactOf(G3, 'c'), -1)).toEqual(['1', '2']);
    expect(e.isComplete()).toBe(true);
  });

  test('G3: ring 3 (two engaged pins) only nudges a few degrees, then jams; nothing leaves', () => {
    const e = new Engine(G3);
    const before = e.state.gapAngle['3'];
    const res = e.rotateBy('3', 1);
    expect(res.events).toEqual([{ type: 'locked', id: '3' }]);
    const turned = Math.abs(e.state.gapAngle['3'] - before);
    expect(turned).toBeGreaterThan(0.01);
    expect(turned).toBeLessThan(0.15); // a few degrees, not a turn
    expect(e.rotateBy('3', 1)).toEqual({ ok: false, reason: 'locked', events: [{ type: 'locked', id: '3' }] }); // already jammed
  });

  test('G3 alternative order: clearing ring 2 first departs [2] only', () => {
    const e = new Engine(G3);
    expect(turn(e, '1', contactOf(G3, 'c'), 1)).toEqual(['2']);
    expect(e.state.present.has('1')).toBe(true); // its pin from ring 3 still holds it
  });
});

describe('rules', () => {
  test('levelComplete follows the last departure', () => {
    const e = new Engine(G1);
    const events = [];
    while (!e.isComplete()) events.push(...e.rotateBy('2', 0.01).events);
    expect(events.at(-1)).toEqual({ type: 'levelComplete' });
  });

  test('a departed ring reports gone', () => {
    const e = new Engine(G1);
    turn(e, '2', contactOf(G1, 'p'), 1);
    expect(e.rotateBy('1', 0.1)).toEqual({ ok: false, reason: 'gone', events: [] });
  });

  test('a zero move is a no-op', () => {
    const e = new Engine(G3);
    expect(e.rotateBy('1', 0)).toEqual({ ok: true, events: [] });
    expect(e.state.present.size).toBe(4);
  });

  test('angles wrap into [0, 2pi)', () => {
    const e = new Engine(G3);
    e.rotateBy('4', -10);
    expect(e.state.gapAngle['4']).toBeGreaterThanOrEqual(0);
    expect(e.state.gapAngle['4']).toBeLessThan(Math.PI * 2);
  });

  test('a closed ring never clears a pin', () => {
    const closed: LevelDef = { ...G1, rings: [G1.rings[0], { ...G1.rings[1], gapHalf: null }] };
    const e = new Engine(closed);
    for (let i = 0; i < 700; i++) e.rotateBy('2', 0.01); // more than a full turn
    expect(e.state.present.size).toBe(2);
  });

  test('a ring with no pins at all departs on the next move', () => {
    const level: LevelDef = { ...G1, rings: [...G1.rings, ring('x', 500, 500, 0)] };
    const e = new Engine(level);
    expect(e.rotateBy('2', 0).events).toEqual([{ type: 'departed', id: 'x' }]);
  });

  test('G1 (experiment): a gap just short of the pin; nudging the owner slides the pin in and frees both', () => {
    const window = G1.rings[1].gapHalf! - G1.pins[0].halfWidth;
    for (const side of [1, -1]) {
      const near = { ...G1, rings: [G1.rings[0], { ...G1.rings[1], gapAngle: Math.PI + side * (window + 0.05) }] };
      const dirs = [1, -1].map((d) => new Engine(near).rotateBy('1', d).events.filter((ev) => ev.type === 'departed').length);
      expect(dirs.sort()).toEqual([0, 2]); // one way slides the pin into the gap, the other way jams
    }
  });

  test('a gap far from the pin: nudging the owner cannot free anything', () => {
    for (const d of [1, -1]) expect(new Engine(G1).rotateBy('1', d).events).toEqual([{ type: 'locked', id: '1' }]);
  });

  test('R5: an owner whose pin is clear turns freely; the pin leaves through the gap and detaches', () => {
    // a is held by b and d (below it); c holds b. Clearing b's pin on a leaves a (still held by d) and lets b turn.
    const [a, b, c, d] = [ring('a', 0, 0, Math.PI), ring('b', 240, 0, Math.PI / 2), ring('c', 480, 0, 0), ring('d', 0, -240, -Math.PI / 2)];
    const level: LevelDef = { schema: 1, id: 't', rings: [a, b, c, d], pins: [pinToward('ba', b, a), pinToward('da', d, a), pinToward('cb', c, b)] };
    const e = new Engine(level);
    turn(e, 'a', 0, -1); // a's gap onto b's pin
    expect(e.state.present.has('a')).toBe(true);
    const before = e.state.gapAngle['b'];
    expect(e.rotateBy('b', 1).events).toEqual([]);
    expect(angDist(e.state.gapAngle['b'], before)).toBeCloseTo(1); // the whole turn
    expect(e.state.detached.has('ba')).toBe(true);
  });

  test('slack 0: an owner with an engaged pin cannot move at all', () => {
    expect(new Engine(G1, { slack: 0 }).rotateBy('1', 0.1).reason).toBe('locked');
  });
});

describe('properties (seeded random play)', () => {
  // Small deterministic PRNG (mulberry32) so failures are reproducible.
  const rng = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ids = G3.rings.map((r) => r.id);
  const snapshot = (e: Engine) => ({ ...e.state, present: [...e.state.present], detached: [...e.state.detached] });

  test.each([1, 2, 3, 4, 5])('seed %i: never throws, present only shrinks, angles stay valid, replay is identical', (seed) => {
    const rand = rng(seed);
    const moves = Array.from({ length: 2000 }, () => [ids[Math.floor(rand() * ids.length)], (rand() - 0.5) * 0.4] as const);
    const e = new Engine(G3);
    let size = e.state.present.size;
    for (const [id, d] of moves) {
      e.rotateBy(id, d);
      expect(e.state.present.size).toBeLessThanOrEqual(size);
      size = e.state.present.size;
    }
    for (const a of Object.values(e.state.gapAngle)) expect(a >= 0 && a < Math.PI * 2).toBe(true);

    const again = new Engine(G3);
    for (const [id, d] of moves) again.rotateBy(id, d);
    expect(snapshot(again)).toEqual(snapshot(e));
  });
});

describe('R10: a free shackle is solid', () => {
  // A holds B with a pin pointing right. Once B has gone, A's shackle stays on A (free). C sits above A.
  // D (lower right) holds A and E (top) holds C, so both stay on the board.
  const at = (deg: number, d = 230): [number, number] => [d * Math.cos((deg * Math.PI) / 180), d * Math.sin((deg * Math.PI) / 180)];
  const A = ring('A', 0, 0, Math.PI), B = ring('B', 230, 0, 0), D = ring('D', ...at(330), Math.PI / 2), E = ring('E', 0, 460, Math.PI / 2);
  const level = (cGap: number): LevelDef => {
    const C = ring('C', 0, 230, cGap);
    return { schema: 1, id: 'r9', rings: [A, B, C, D, E], pins: [pinToward('ab', A, B), pinToward('da', D, A), pinToward('ec', E, C)] };
  };
  const freed = (cGap: number) => {
    const e = new Engine(level(cGap));
    expect(turn(e, 'B', Math.PI, 1)).toEqual(['B']); // B's gap onto the pin: B leaves, A keeps its shackle
    return e;
  };

  test("turning A swings its free shackle into C's tube: A stops (locked)", () => {
    const e = freed(0); // C's gap faces right, away from A
    const start = e.state.gapAngle.A;
    let locked = false;
    for (let i = 0; i < 200 && !locked; i++) locked = e.rotateBy('A', 0.01).reason === 'locked';
    expect(locked).toBe(true);
    const turned = angDist(e.state.gapAngle.A, start);
    expect(turned).toBeGreaterThan(0.3); // it turns freely until the shackle meets C...
    expect(turned).toBeLessThan(Math.PI / 2); // ...and never sweeps across C's tube
    expect(e.stubHits(level(0).pins[0])).toBe(false);
  });

  test("with C's gap facing it, the shackle passes through C's opening", () => {
    const e = freed(-Math.PI / 2); // C's gap faces down, toward A
    for (let i = 0; i < 157; i++) expect(e.rotateBy('A', 0.01).ok).toBe(true); // a quarter turn and more
  });

  test("C cannot close its tube onto A's shackle resting in its gap", () => {
    const e = freed(-Math.PI / 2);
    for (let i = 0; i < 157; i++) e.rotateBy('A', 0.01); // A's shackle now points up, inside C's gap
    let locked = false;
    for (let i = 0; i < 200 && !locked; i++) locked = e.rotateBy('C', 0.01).reason === 'locked';
    expect(locked).toBe(true);
  });
});

test('a bomb destroys a ring with its pins; rings only it held leave, and the last ring wins', () => {
  const e = new Engine(G3);
  expect(e.destroy('3').events).toEqual([{ type: 'departed', id: '3' }, { type: 'departed', id: '4' }]); // 4 hung only on 3's pin
  expect(e.state.present.has('1')).toBe(true); // still held by 2
  expect(e.destroy('3').ok).toBe(false); // already gone
  expect(e.destroy('2').events).toEqual([{ type: 'departed', id: '2' }, { type: 'departed', id: '1' }, { type: 'levelComplete' }]);
  expect(e.isComplete()).toBe(true);
});
