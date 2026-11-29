// Hint tests (gameplan 9.4): the hint is the stored plan's next step from the current board, it
// never changes the board, and a player who only ever follows hints clears the level.
import { expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { nextHint } from '../src/engine/hint';
import { playMove } from '../src/engine/replay';
import type { LevelDef } from '../src/engine/types';
import { LEVELS } from '../src/levels/registry';

const first = (n: number): LevelDef => LEVELS[n - 1][0];

test('a hint is the next step of the stored plan and leaves the board untouched', () => {
  const level = first(6);
  const plan = level.meta!.solution!;
  const e = new Engine(level);
  const before = JSON.stringify(e.snapshot(), (_, v) => (v instanceof Set ? [...v] : v));
  expect(nextHint(e, plan)).toEqual(plan[0]);
  expect(JSON.stringify(e.snapshot(), (_, v) => (v instanceof Set ? [...v] : v))).toBe(before);
  playMove(e, plan[0]);
  expect(nextHint(e, plan)).toEqual(plan[1]);
});

test.each([1, 6, 12, 16, 20])('following only hints clears level %i (rods included)', (n) => {
  const level = first(n);
  const e = new Engine(level);
  for (let step = 0; step < 2 * level.meta!.solution!.length && !e.isComplete(); step++) {
    const hint = nextHint(e, level.meta!.solution!);
    expect(hint, `step ${step}`).not.toBeNull();
    expect(playMove(e, hint!)).toBe(true);
  }
  expect(e.isComplete()).toBe(true);
  expect(nextHint(e, level.meta!.solution!)).toBeNull(); // nothing left to hint
}, 60_000);
