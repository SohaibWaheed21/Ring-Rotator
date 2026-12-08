// Solver tests (gameplan 10.3): shortest solutions on known boards, a deadlocked board,
// and every solution replayed as real drags must clear the board.
import { expect, test } from 'vitest';
import { solve } from '../src/engine/solver';
import { Engine } from '../src/engine/Engine';
import { playAll, playMove } from '../src/engine/replay';
import { G1, G3, replays } from './boards';

test('G1 is one move', () => {
  const { solution } = solve(G1);
  expect(solution).toEqual([{ ring: '2', gapAngle: expect.any(Number) }]);
  expect(replays(G1, solution!)).toBe(true);
});

test('G3 takes three moves and replays cleanly', () => {
  const { solution } = solve(G3);
  expect(solution).toHaveLength(3);
  expect(replays(G3, solution!)).toBe(true);
});

test('a deadlocked board has no solution', () => {
  const back = { ...G1.pins[0], id: 'q', owner: '2', held: '1', attach: Math.PI - G1.rings[1].gapAngle };
  expect(solve({ ...G1, pins: [...G1.pins, back] }).solution).toBeNull();
});

test('the budget stops the search', () => {
  expect(solve(G3, 2)).toEqual({ solution: null, explored: 2 });
});

test('a search from a mid-game board finishes the level from there (the hint fallback)', () => {
  const full = solve(G3).solution!;
  const engine = new Engine(G3);
  playMove(engine, full[0]);
  const rest = solve(G3, 200_000, {}, engine.snapshot()).solution!;
  expect(rest.length).toBeLessThan(full.length);
  expect(playAll(engine, rest)).toBe(true);
});
