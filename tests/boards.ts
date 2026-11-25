// Test helpers: our own generic boards for golden replays G1 and G3 (not the private
// reference fixtures), plus a drag simulator that turns a ring in small steps the way
// a finger would, so departures happen mid-drag exactly as in the real game.
import { Engine, contactAngle } from '../src/engine/Engine';
import { wrap } from '../src/engine/angles';
import { GAP_HALF, PIN_HALF_WIDTH } from '../src/engine/config';
import type { LevelDef, PinDef, RingDef } from '../src/engine/types';

export const ring = (id: string, cx: number, cy: number, gapAngle: number, r = 100): RingDef =>
  ({ id, cx, cy, r, tube: 14, gapHalf: GAP_HALF, gapAngle, color: 'c1' });

/** The two points where circles a and b cross; [0] is left of the a->b direction. */
function crossings(a: RingDef, b: RingDef): [number, number][] {
  const dx = b.cx - a.cx, dy = b.cy - a.cy, d = Math.hypot(dx, dy);
  const l = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
  const h = Math.sqrt(a.r * a.r - l * l);
  const mx = a.cx + (dx * l) / d, my = a.cy + (dy * l) / d;
  return [[mx - (dy * h) / d, my + (dx * h) / d], [mx + (dy * h) / d, my - (dx * h) / d]];
}

/** A pin owned by `owner` sitting on one of the two places where it crosses `held`. */
export function pinAt(id: string, owner: RingDef, held: RingDef, side: 0 | 1): PinDef {
  const [x, y] = crossings(owner, held)[side];
  return {
    id, owner: owner.id, held: held.id, halfWidth: PIN_HALF_WIDTH,
    attach: Math.atan2(y - owner.cy, x - owner.cx) - owner.gapAngle,
    len: Math.hypot(x - owner.cx, y - owner.cy) - owner.r,
  };
}

/** Angle the held ring's gap must face to clear this pin. */
export function contactOf(level: LevelDef, pinId: string) {
  const p = level.pins.find((q) => q.id === pinId)!;
  const byId = (id: string) => level.rings.find((r) => r.id === id)!;
  return contactAngle(p, byId(p.owner), byId(p.held));
}

/** Drag ring `id` in direction dir (1 = counter-clockwise, -1 = clockwise) until its gap faces `target`. Returns departures. */
export function turn(engine: Engine, id: string, target: number, dir: 1 | -1, step = 0.01) {
  const departed: string[] = [];
  let left = wrap(dir * (target - engine.state.gapAngle[id]));
  while (left > 1e-9) {
    const d = Math.min(step, left);
    left -= d;
    const res = engine.rotateBy(id, dir * d);
    if (res.reason === 'gone') break; // the dragged ring itself flew away
    if (res.reason === 'locked') throw new Error(`ring ${id} is locked`);
    for (const e of res.events) if (e.type === 'departed') departed.push(e.id);
  }
  return departed.sort();
}

// G1: two rings, ring 1 owns one pin hooking ring 2.
const g1r1 = ring('1', -80, 0, Math.PI, 110);
const g1r2 = ring('2', 80, 0, 0, 110);
export const G1: LevelDef = { schema: 1, id: 'test-g1', rings: [g1r1, g1r2], pins: [pinAt('p', g1r1, g1r2, 0)] };

// G3: four rings. Ring 3 hooks rings 1 and 4; ring 2 hooks ring 1.
const r1 = ring('1', 0, 0, 3.6);
const r2 = ring('2', 0, -150, -Math.PI / 2);
const r3 = ring('3', 0, 150, Math.PI / 2);
const r4 = ring('4', 150, 200, -Math.PI / 2);
export const G3: LevelDef = {
  schema: 1, id: 'test-g3', rings: [r1, r2, r3, r4],
  pins: [pinAt('a', r3, r1, 1), pinAt('b', r3, r4, 0), pinAt('c', r2, r1, 1)],
};

