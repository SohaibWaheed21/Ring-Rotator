// Engine rule tests (gameplan 6.3, 6.4) and golden replays G1 and G3 (6.7), on our own boards.
// Departures inside one move are compared as sorted lists (order within a move is not significant).
import { describe, expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { G1, G3, contactOf, ring, turn } from './boards';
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

  test('G3: ring 3 is locked at the start (two engaged pins)', () => {
    const e = new Engine(G3);
    const before = e.state.gapAngle['3'];
    expect(e.rotateBy('3', 0.1)).toEqual({ ok: false, reason: 'locked', events: [{ type: 'locked', id: '3' }] });
    expect(e.state.gapAngle['3']).toBe(before);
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

  test('policy atMostOneOwnedPinEngaged: owner drags its one pin, which detaches past DETACH_ANGLE', () => {
    const e = new Engine(G1, { rotationPolicy: 'atMostOneOwnedPinEngaged', detachAngle: 0.15 });
    expect(e.rotateBy('1', 0.1)).toEqual({ ok: true, events: [] });
    expect(e.state.detached.size).toBe(0);
    const res = e.rotateBy('1', 0.1); // 0.2 from start > 0.15
    expect(e.state.detached.has('p')).toBe(true);
    expect(res.events.filter((ev) => ev.type === 'departed').length).toBe(2); // nothing holds either ring now
  });

  test('policy atMostOneOwnedPinEngaged still locks a ring with two engaged pins', () => {
    const e = new Engine(G3, { rotationPolicy: 'atMostOneOwnedPinEngaged' });
    expect(e.rotateBy('3', 0.1).reason).toBe('locked');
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
