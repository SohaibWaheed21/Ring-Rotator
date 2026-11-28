// Level lint tests (gameplan 6.6): each rule fires on a broken board and stays quiet on good ones.
import { expect, test } from 'vitest';
import { lintLevel } from '../src/engine/lint';
import { G1, G3, ring } from './boards';
import type { LevelDef } from '../src/engine/types';

const errorsOf = (l: LevelDef) => lintLevel(l).errors.join('\n');

test('the test boards are clean', () => {
  expect(lintLevel(G1)).toEqual({ errors: [], warnings: [] });
  expect(lintLevel(G3)).toEqual({ errors: [], warnings: [] });
});

test('duplicate ids', () => {
  expect(errorsOf({ ...G3, rings: [...G3.rings, G3.rings[0]] })).toMatch(/duplicate ring id "1"/);
});

test('pin must join two existing, different rings', () => {
  expect(errorsOf({ ...G1, pins: [{ ...G1.pins[0], held: 'nope' }] })).toMatch(/must be a ring and another ring or bar/);
  expect(errorsOf({ ...G1, pins: [{ ...G1.pins[0], held: '1' }] })).toMatch(/must be a ring and another ring or bar/);
});

test('stub end must lie on the held tube', () => {
  expect(errorsOf({ ...G1, pins: [{ ...G1.pins[0], attach: G1.pins[0].attach + 1 }] })).toMatch(/stub end is [\d.]+ from ring 2/);
});

test('a pin may not hold a closed ring', () => {
  expect(errorsOf({ ...G1, rings: [G1.rings[0], { ...G1.rings[1], gapHalf: null }] })).toMatch(/holds closed ring 2/);
});

test('no ring may start departable', () => {
  expect(errorsOf({ ...G1, rings: [...G1.rings, ring('x', 600, 0, 0)] })).toMatch(/ring x would depart/);
  const gapOnPin = { ...G1, rings: [G1.rings[0], { ...G1.rings[1], gapAngle: Math.PI }] };
  expect(errorsOf(gapOnPin)).toMatch(/ring 1 would depart/);
});

test('warns when ring tubes overlap, not when rings are apart or nested clear', () => {
  const crossing = { ...G3, rings: [...G3.rings, ring('x', 0, 380, 0)] }; // crosses ring 3 from above
  expect(lintLevel(crossing).warnings.join()).toMatch(/rings 3 and x overlap/);
  const touching = { ...G3, rings: [...G3.rings, ring('t', 0, 465, 0)] }; // tubes just touch
  expect(lintLevel(touching).warnings.join()).toMatch(/rings 3 and t overlap/);
  const apart = { ...G3, rings: [...G3.rings, ring('a', 0, 500, 0)] };
  expect(lintLevel(apart).warnings.join()).not.toMatch(/ring.* a overlap/);
  const nested = { ...G3, rings: [...G3.rings, ring('n', -160, 0, 0, 40)] }; // well inside ring 1
  expect(lintLevel(nested).warnings.join()).not.toMatch(/ring.* n overlap/);
});

test('a board with no solution is an error', () => {
  // Two rings that each pin the other: both locked forever.
  const [a, b] = G1.rings;
  const back = { ...G1.pins[0], id: 'q', owner: '2', held: '1', attach: Math.PI - b.gapAngle };
  expect(errorsOf({ ...G1, rings: [a, b], pins: [...G1.pins, back] })).toMatch(/no solution/);
});
