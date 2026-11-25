// Test helpers: our own generic boards for golden replays G1 and G3 (not the private
// reference fixtures), plus a drag simulator that turns a ring in small steps the way
// a finger would, so departures happen mid-drag exactly as in the real game.
import { Engine, contactAngle } from '../src/engine/Engine';
import { angDelta, wrap } from '../src/engine/angles';
import { GAP_HALF, PIN_HALF_WIDTH } from '../src/engine/config';
import type { LevelDef, PinDef, RingDef } from '../src/engine/types';

export const ring = (id: string, cx: number, cy: number, gapAngle: number, r = 100): RingDef =>
  ({ id, cx, cy, r, tube: 14, gapHalf: GAP_HALF, gapAngle, color: 'c1' });

/** A pin whose stub runs from `owner` straight towards `held`'s centre, ending on held's near tube. */
export function pinToward(id: string, owner: RingDef, held: RingDef): PinDef {
  const d = Math.hypot(held.cx - owner.cx, held.cy - owner.cy);
  return {
    id, owner: owner.id, held: held.id, halfWidth: PIN_HALF_WIDTH,
    attach: Math.atan2(held.cy - owner.cy, held.cx - owner.cx) - owner.gapAngle,
    len: d - held.r - owner.r,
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

/** Replay moves as finger drags (shortest way round) and report whether the board clears. */
export function replays(level: LevelDef, moves: { ring: string; gapAngle: number }[]) {
  const e = new Engine(level);
  for (const m of moves) turn(e, m.ring, m.gapAngle, angDelta(e.state.gapAngle[m.ring], m.gapAngle) >= 0 ? 1 : -1);
  return e.isComplete();
}

// Boards follow the reference style: rings apart, joined only by pin stubs.
// G1: two rings, ring 1 owns one pin hooking ring 2 (contact on ring 2 faces left).
const g1r1 = ring('1', -120, 0, Math.PI);
const g1r2 = ring('2', 120, 0, 0);
export const G1: LevelDef = { schema: 1, id: 'test-g1', rings: [g1r1, g1r2], pins: [pinToward('p', g1r1, g1r2)] };

// G3: four rings. Ring 3 (top) hooks rings 1 (left) and 4 (right); ring 2 (bottom) hooks ring 1.
const r1 = ring('1', -160, 0, Math.PI);
const r2 = ring('2', 0, -290, -Math.PI / 2);
const r3 = ring('3', 0, 250, Math.PI / 2);
const r4 = ring('4', 160, 0, 0);
export const G3: LevelDef = {
  schema: 1, id: 'test-g3', rings: [r1, r2, r3, r4],
  pins: [pinToward('a', r3, r1), pinToward('b', r3, r4), pinToward('c', r2, r1)],
};

