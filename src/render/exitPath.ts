// exitPath: the slide-off of a freed ring (BoardView's departure animation), kept free of Babylon so
// it can be tested on its own. Pure geometry on the engine's rings, pins and what is still present.
import type { Engine } from '../engine/Engine';
import type { RingDef } from '../engine/types';

const SLIDE_DIST = 0.45; // at most this fraction of the ring's radius
/**
 * Which way a freed ring slides off, and how far, so neither it nor its shackles cross another ring.
 * Each shackle lies on the line between the two rings' centres, so moving straight away from every
 * ring it is linked to pulls each clip out through the other ring's gap; unlinked neighbours push
 * it away too, more weakly. It goes only as far as the free space allows (side by side, or inside a
 * big ring). No safe way out (linked on opposite sides, or boxed in): [0, 0, 0], it shatters in place.
 * shortcut: bars are not checked; a ring may slide over a bar, fine while bars sit outside rings.
 */
export function exitPath(def: RingDef, engine: Engine): [number, number, number] {
  const others = [...engine.rings.values()].filter((o) => o.id !== def.id && engine.state.present.has(o.id));
  const linked = new Set(engine.pins.flatMap((p) => (p.owner === def.id ? [p.held] : p.held === def.id ? [p.owner] : [])));
  const nested = (o: RingDef) => Math.hypot(def.cx - o.cx, def.cy - o.cy) < Math.abs(def.r - o.r) + 1;
  let ux = 0, uy = 0;
  for (const o of others) {
    if (nested(o)) continue;
    const dx = def.cx - o.cx, dy = def.cy - o.cy, d = Math.hypot(dx, dy);
    const w = (linked.has(o.id) ? 4 : 1) / (d * d);
    ux += (dx / d) * w;
    uy += (dy / d) * w;
  }
  const len = Math.hypot(ux, uy);
  if (len < 1e-9) return [0, 0, 0];
  [ux, uy] = [ux / len, uy / len];
  for (const o of others) { // every linked ring must be left behind, or a clip would cross its tube
    if (!linked.has(o.id) || nested(o)) continue;
    const dx = def.cx - o.cx, dy = def.cy - o.cy;
    if ((dx * ux + dy * uy) / Math.hypot(dx, dy) < 0.5) return [0, 0, 0];
  }
  let max = def.r * SLIDE_DIST;
  for (const o of others) { // stop before touching any ring: |c + s*u - o| reaches the limit
    const ax = def.cx - o.cx, ay = def.cy - o.cy;
    const inside = nested(o);
    const limit = inside ? Math.abs(def.r - o.r) - def.tube - o.tube - 2 : def.r + o.r + def.tube + o.tube + 2;
    const b = 2 * (ax * ux + ay * uy), c = ax * ax + ay * ay - limit * limit, disc = b * b - 4 * c;
    if (disc < 0) continue;
    const s = inside ? (-b + Math.sqrt(disc)) / 2 : (-b - Math.sqrt(disc)) / 2;
    if (s > 0) max = Math.min(max, s);
  }
  return max < 8 ? [0, 0, 0] : [ux, uy, max];
}

