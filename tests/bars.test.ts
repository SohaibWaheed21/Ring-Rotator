// Slide bars and stop rods (gameplan 6.3b): collisions both ways, release from the clamps,
// rings leaving with a bar inside, pins hooking a bar, lint rules, and the solver using bars.
import { describe, expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { lintLevel } from '../src/engine/lint';
import { solve } from '../src/engine/solver';
import type { BarDef, LevelDef } from '../src/engine/types';
import { pinToward, replays, ring, turn } from './boards';

// A (left) and B (right) face each other; a rod runs from inside A, through both gaps, to inside B,
// held by one clamp between them. C pins A from above; D pins B from the lower left (240 deg).
const A = ring('A', -130, 0, 0);
const B = ring('B', 130, 0, Math.PI);
const C = ring('C', -130, 230, Math.PI / 2);
const D = ring('D', 130 + 230 * Math.cos((4 * Math.PI) / 3), 230 * Math.sin((4 * Math.PI) / 3), (4 * Math.PI) / 3);
const rod: BarDef = { id: 'S1', points: [[-170, 0], [170, 0]], width: 6, axis: 0, clamps: [[0, 0]], color: 'c5' };
const BOARD: LevelDef = { schema: 1, id: 'bars', rings: [A, B, C, D], pins: [pinToward('CA', C, A), pinToward('DB', D, B)], bars: [rod] };
const departed = (r: { events: { type: string; id?: string }[] }) => r.events.filter((e) => e.type === 'departed').map((e) => e.id);

describe('bars', () => {
  test('the board is clean', () => expect(lintLevel(BOARD)).toEqual({ errors: [], warnings: [] }));

  test('stop effect: a ring with the rod in its gap only turns while its gap stays around the rod', () => {
    const e = new Engine(BOARD);
    const res = e.rotateBy('A', 1.6); // would need about 90 deg to clear C's pin
    expect(res.events).toContainEqual({ type: 'locked', id: 'A' });
    expect(e.state.gapAngle['A']).toBeGreaterThan(0.5);
    expect(e.state.gapAngle['A']).toBeLessThan(0.8);
    expect(e.state.present.has('A')).toBe(true);
  });

  test('the rod jams against the far tube both ways while A and B are there', () => {
    for (const d of [500, -500]) {
      const e = new Engine(BOARD);
      expect(e.slideBy('S1', d).events).toEqual([{ type: 'locked', id: 'S1' }]);
      expect(Math.abs(e.state.offset['S1'])).toBeGreaterThan(20);
      expect(Math.abs(e.state.offset['S1'])).toBeLessThan(60);
      expect(e.state.present.has('S1')).toBe(true);
    }
  });

  test('B leaves with the rod still inside it; then the rod comes free; then A can turn and leave', () => {
    const e = new Engine(BOARD);
    expect(turn(e, 'B', 3.75, 1)).toEqual(['B', 'D']); // gap to 215 deg covers D's pin at 240; the rod (still in B) allows it
    expect(departed(e.slideBy('S1', 500))).toEqual(['S1']);    // nothing in the way now: pulled clear
    expect(turn(e, 'A', Math.PI / 2, 1)).toEqual(['A', 'C']);
    expect(e.isComplete()).toBe(true);
  });

  test('the solver solves it; without pin sliding it must pull the rod; both solutions replay as drags', () => {
    const sliding = solve(BOARD).solution!; // can skip the rod: nudging C slides its pin into A's (rod-limited) gap
    expect(replays(BOARD, sliding)).toBe(true);
    const plain = solve(BOARD, 200_000, { slack: 0 }).solution!;
    expect(plain.some((m) => 'bar' in m)).toBe(true);
    expect(replays(BOARD, plain)).toBe(true);
  });

  test('a ring hooked on a bar leaves as soon as the bar slides out from under its stub (G3f, H3)', () => {
    const bar: BarDef = { id: 'S1', points: [[-200, 0], [200, 0]], width: 6, axis: 0, clamps: [[-150, 0], [150, 0]], color: 'c5' };
    const E = ring('E', 0, 160, Math.PI / 2);
    const pin = { id: 'ES', owner: 'E', held: 'S1', attach: -Math.PI, len: 160 - 100, halfWidth: 0.12 }; // straight down onto the bar
    const level: LevelDef = { schema: 1, id: 'hook', rings: [E], pins: [pin], bars: [bar] };
    expect(lintLevel(level).errors).toEqual([]);
    const e = new Engine(level);
    expect(departed(e.slideBy('S1', 150))).toEqual([]);         // still under the stub
    expect(departed(e.slideBy('S1', 60))).toEqual(['E']);       // left end passed x = 0: E is free
    expect(departed(e.slideBy('S1', 200))).toEqual(['S1']);     // past both clamps: the bar comes free
  });

  test('lint: clamps must be on the bar, and a bar may not start inside a tube', () => {
    expect(lintLevel({ ...BOARD, bars: [{ ...rod, clamps: [[0, 50]] }] }).errors.join()).toMatch(/clamp .* not on the bar/);
    expect(lintLevel({ ...BOARD, rings: [{ ...A, gapAngle: Math.PI / 2 }, B, C, D] }).errors.join()).toMatch(/S1 starts inside ring A/);
  });
});
