// Shipped-level checks: every original level in src/levels passes lint, and its recorded
// solution, replayed as real drags, clears the board. Also the score rule.
import { expect, test } from 'vitest';
import { lintLevel } from '../src/engine/lint';
import { Score } from '../src/game/Score';
import type { LevelDef } from '../src/engine/types';
import { replays } from './boards';
import { LEVELS } from '../src/levels/registry';
import { freeBars } from '../tools/levelgen';

const levels = Object.entries(import.meta.glob<LevelDef>('../src/levels/*.json', { eager: true, import: 'default' }));

test('there is at least one level', () => expect(levels.length).toBeGreaterThan(0));

test.each(levels)('%s passes lint and its solution clears the board', (_, level) => {
  // The replayed solution proves the board solvable, so skip lint's solver (minutes on 30k+ state boards).
  expect(lintLevel(level, { skipSolver: true })).toEqual({ errors: [], warnings: [] });
  expect(replays(level, level.meta!.solution!)).toBe(true);
});

test('difficulty rises in a sawtooth: each block of five levels is harder on average than the last', () => {
  const d = LEVELS.map((boards) => Math.max(...boards.map((b) => b.meta!.difficulty!)));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const blocks = Array.from({ length: Math.ceil(d.length / 5) }, (_, k) => avg(d.slice(5 * k, 5 * k + 5)));
  blocks.forEach((b, i) => i && expect(b, `levels ${i * 5 + 1}-${i * 5 + 5}`).toBeGreaterThan(blocks[i - 1]));
  expect(avg(d.slice(-10))).toBeGreaterThan(avg(d.slice(0, 10)) * 2);
});

test('board variants of a level have similar difficulty', () => {
  for (const boards of LEVELS) {
    const ds = boards.map((b) => b.meta!.difficulty!);
    expect(Math.max(...ds) - Math.min(...ds), boards[0].id).toBeLessThan(4);
  }
});

test('every level with a rod needs it slid: its solution moves a bar', () => {
  for (const [file, level] of levels) if (level.bars?.length) expect(level.meta!.solution!.some((m) => 'bar' in m), file).toBe(true);
});

test('no bar holding a ring slides straight off on move one', () => {
  for (const [file, level] of levels) expect(freeBars(level), file).toEqual([]);
});

test('score: cascades pay more', () => {
  const s = new Score();
  expect(s.addMove(1)).toBe(100);
  expect(s.addMove(2)).toBe(100 + 100 + 200);
  s.reset();
  expect(s.total).toBe(0);
});
