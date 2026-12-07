// exitPath tests: a freed ring slides away from the rings it is linked to (so its shackles leave
// through their gaps), stops before touching another ring, and stays put when there is no safe way.
import { expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { exitPath } from '../src/render/exitPath';
import type { LevelDef } from '../src/engine/types';
import { pinToward, ring } from './boards';

const board = (rings: ReturnType<typeof ring>[], pins: [string, string][]): Engine => {
  const byId = (id: string) => rings.find((r) => r.id === id)!;
  const level: LevelDef = { schema: 1, id: 'exit', rings, pins: pins.map(([o, h]) => pinToward(`${o}${h}`, byId(o), byId(h))) };
  const e = new Engine(level);
  e.state.present.delete('X'); // X has just been freed
  return e;
};

test('linked on one side: slides straight away from it', () => {
  const e = board([ring('A', -230, 0, 0), ring('X', 0, 0, Math.PI)], [['A', 'X']]);
  const [ux, uy, d] = exitPath(e.rings.get('X')!, e);
  expect(ux).toBeGreaterThan(0.99);
  expect(Math.abs(uy)).toBeLessThan(0.01);
  expect(d).toBeGreaterThan(0);
});

test('linked on opposite sides: no safe way out, it shatters in place', () => {
  const e = board([ring('A', -230, 0, 0), ring('X', 0, 0, Math.PI), ring('B', 230, 0, Math.PI)], [['A', 'X'], ['X', 'B']]);
  expect(exitPath(e.rings.get('X')!, e)).toEqual([0, 0, 0]);
});

test('an unlinked ring in the way cuts the slide short (it never touches)', () => {
  const free = board([ring('A', -230, 0, 0), ring('X', 0, 0, Math.PI)], [['A', 'X']]);
  const near = board([ring('A', -230, 0, 0), ring('X', 0, 0, Math.PI), ring('C', 245, 0, 0)], [['A', 'X']]);
  const far = exitPath(free.rings.get('X')!, free)[2];
  const [, , d] = exitPath(near.rings.get('X')!, near);
  expect(d).toBeLessThan(far);
  expect(245 - d).toBeGreaterThanOrEqual(100 + 100 + 14 + 14 + 2 - 1e-6); // centres stay at least two radii + tubes apart
});
