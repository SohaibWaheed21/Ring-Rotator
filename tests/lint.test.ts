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
  expect(errorsOf({ ...G1, pins: [{ ...G1.pins[0], held: 'nope' }] })).toMatch(/two existing rings/);
  expect(errorsOf({ ...G1, pins: [{ ...G1.pins[0], held: '1' }] })).toMatch(/two existing rings/);
});

test('stub end must lie on the held tube', () => {
  expect(errorsOf({ ...G1, pins: [{ ...G1.pins[0], attach: G1.pins[0].attach + 1 }] })).toMatch(/stub end is [\d.]+ from ring 2/);
});

test('a pin may not hold a closed ring', () => {
  expect(errorsOf({ ...G1, rings: [G1.rings[0], { ...G1.rings[1], gapHalf: null }] })).toMatch(/holds closed ring 2/);
});

test('no ring may start departable', () => {
  expect(errorsOf({ ...G1, rings: [...G1.rings, ring('x', 600, 0, 0)] })).toMatch(/ring x would depart/);
  const gapOnPin = { ...G1, rings: [G1.rings[0], { ...G1.rings[1], gapAngle: 2.385 }] };
  expect(errorsOf(gapOnPin)).toMatch(/ring 1 would depart/);
});

test('warns about tangent or coincident rings', () => {
  const tangent = { ...G3, rings: [...G3.rings, ring('t', 0, 350, 0)] }; // touches ring 3 from above
  expect(lintLevel(tangent).warnings.join()).toMatch(/rings 3 and t touch/);
  const concentric = { ...G3, rings: [...G3.rings, ring('k', 0, 0, 0, 105)] };
  expect(lintLevel(concentric).warnings.join()).toMatch(/rings 1 and k touch/);
});
