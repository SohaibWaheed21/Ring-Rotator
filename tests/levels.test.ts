// Shipped-level checks: every original level in src/levels passes lint, and its recorded
// solution, replayed as real drags, clears the board. Also the score rule.
import { expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { lintLevel } from '../src/engine/lint';
import { angDelta } from '../src/engine/angles';
import { Score } from '../src/game/Score';
import type { LevelDef } from '../src/engine/types';
import { turn } from './boards';

const levels = Object.entries(import.meta.glob<LevelDef>('../src/levels/*.json', { eager: true, import: 'default' }));

test('there is at least one level', () => expect(levels.length).toBeGreaterThan(0));

test.each(levels)('%s passes lint and its solution clears the board', (_, level) => {
  expect(lintLevel(level)).toEqual({ errors: [], warnings: [] });
  const e = new Engine(level);
  for (const { ring, gapAngle } of level.meta!.solution!) {
    turn(e, ring, gapAngle, angDelta(e.state.gapAngle[ring], gapAngle) >= 0 ? 1 : -1);
  }
  expect(e.isComplete()).toBe(true);
});

test('score: cascades pay more', () => {
  const s = new Score();
  expect(s.addMove(1)).toBe(100);
  expect(s.addMove(2)).toBe(100 + 100 + 200);
  s.reset();
  expect(s.total).toBe(0);
});
