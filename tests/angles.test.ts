// Unit tests for src/engine/angles.ts: wrap-around at 0/2pi, negatives, signed deltas.
import { expect, test } from 'vitest';
import { TAU, angDelta, angDist, wrap } from '../src/engine/angles';

test('wrap', () => {
  expect(wrap(0)).toBe(0);
  expect(wrap(TAU)).toBe(0);
  expect(wrap(-0.5)).toBeCloseTo(TAU - 0.5);
  expect(wrap(3 * TAU + 1)).toBeCloseTo(1);
});

test('angDist is symmetric and crosses 0', () => {
  expect(angDist(0.1, TAU - 0.1)).toBeCloseTo(0.2);
  expect(angDist(TAU - 0.1, 0.1)).toBeCloseTo(0.2);
  expect(angDist(0, Math.PI)).toBeCloseTo(Math.PI);
});

test('angDelta is signed and takes the short way across 0', () => {
  expect(angDelta(0.1, 0.3)).toBeCloseTo(0.2);
  expect(angDelta(0.3, 0.1)).toBeCloseTo(-0.2);
  expect(angDelta(TAU - 0.1, 0.1)).toBeCloseTo(0.2);
  expect(angDelta(0.1, TAU - 0.1)).toBeCloseTo(-0.2);
  expect(angDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2); // atan2 seam
});
