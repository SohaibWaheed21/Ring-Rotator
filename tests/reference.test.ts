// Reference conformance (gameplan 7): replays the guide's walkthrough for each private
// fixture (fixtures/reference/levelN.json, traced from reference/ by tools/trace_reference.py)
// and checks the exact rings that leave at every step. Each move drags the ring the stated
// way until its gap faces the pin nearest the guide's direction (the guide only gives eight
// compass directions, "roughly"); the test also checks that pin is within AIM_TOLERANCE of
// the stated direction, so it tests the traced geometry and the rules together.
// Skipped when the private fixtures are absent (they are never committed).
import { describe, expect, test } from 'vitest';
import { Engine } from '../src/engine/Engine';
import { lintLevel } from '../src/engine/lint';
import type { LevelDef } from '../src/engine/types';
import { angDist } from '../src/engine/angles';
import { solve } from '../src/engine/solver';
import { contactOf, replays, turn } from './boards';

const AIM_TOLERANCE = (50 * Math.PI) / 180;

export interface WalkStep { ring: string; dir: 1 | -1; facesText: string; faces: number; expect: string[]; }
type Fixture = LevelDef & { fixtureOnly: true; walkthrough: WalkStep[] };

const fixtures = Object.entries(import.meta.glob<Fixture>('../fixtures/reference/*.json', { eager: true, import: 'default' }));

describe.skipIf(!fixtures.length)('reference fixtures', () => {
  test.each(fixtures)('%s has no lint errors', (_, level) => {
    expect(lintLevel(level).errors).toEqual([]);
  });

  /** The contact angle of the still-active pin on `ring` nearest the guide's stated direction. */
  const aim = (level: Fixture, s: WalkStep, e = new Engine(level)) =>
    level.pins.filter((p) => p.held === s.ring && e.isActive(p)).map((p) => contactOf(level, p.id))
      .sort((a, b) => angDist(a, s.faces) - angDist(b, s.faces))[0];

  test.each(fixtures)('%s: walkthrough gives the expected departures, and every stated direction points at a pin', (_, level) => {
    const e = new Engine(level);
    const label = (s: WalkStep) => `Ring ${s.ring} ${s.dir > 0 ? 'ccw' : 'cw'} to ${s.facesText}`;
    const got = level.walkthrough.map((s) => {
      const target = aim(level, s, e);
      expect(angDist(target, s.faces), label(s)).toBeLessThan(AIM_TOLERANCE);
      return [label(s), turn(e, s.ring, target, s.dir)];
    });
    expect(got).toEqual(level.walkthrough.map((s) => [label(s), s.expect]));
    expect(e.isComplete()).toBe(true);
  });

  test.each(fixtures)('%s: the solver finds a solution that replays as real drags', (_, level) => {
    const { solution } = solve(level);
    expect(solution).not.toBeNull();
    expect(solution!.length).toBeLessThanOrEqual(level.walkthrough.length);
    expect(replays(level, solution!)).toBe(true);
  }, 60_000); // a full solve, slow in a parallel test run
});
