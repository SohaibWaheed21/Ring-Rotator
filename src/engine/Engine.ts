// Engine: the game rules (gameplan Section 6) as pure, deterministic TypeScript.
// Game calls rotateBy() / slideBy() with pointer deltas; the returned events (locked, departed,
// levelComplete) drive the renderer, audio and UI. The renderer may read `state` and the query
// methods but must never change state. Same level + same moves = same result, always.
import { angDist, wrap } from './angles.ts';
import { BAR_LOOK, PIN_SLACK } from './config.ts';
import type { BarDef, EngineEvent, LevelDef, MoveResult, PinDef, RingDef, State } from './types.ts';

/** World position of a pin's far end, with its owner's gap at `ownerAngle` (default: the owner's starting angle). */
export function pinEnd(pin: PinDef, owner: RingDef, ownerAngle = owner.gapAngle): [number, number] {
  const a = ownerAngle + pin.attach;
  const d = owner.r + pin.len;
  return [owner.cx + d * Math.cos(a), owner.cy + d * Math.sin(a)];
}

/** World angle, seen from the held ring's centre, where the pin straddles its tube. */
export function contactAngle(pin: PinDef, owner: RingDef, held: RingDef, ownerAngle = owner.gapAngle) {
  const [x, y] = pinEnd(pin, owner, ownerAngle);
  return Math.atan2(y - held.cy, x - held.cx);
}

/** Distance from (x, y) to a bar's centre-line after it has slid `offset` along its track. */
export function distToBar(bar: BarDef, offset: number, x: number, y: number) {
  const ox = offset * Math.cos(bar.axis), oy = offset * Math.sin(bar.axis);
  let best = Infinity;
  for (let i = 1; i < bar.points.length; i++) {
    const [ax, ay] = bar.points[i - 1], [bx, by] = bar.points[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ox - ax) * dx + (y - oy - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ox - ax - t * dx, y - oy - ay - t * dy));
  }
  return best;
}

/** Points along a bar's centre-line, a few units apart (used for collision tests). */
function samplesOf(bar: BarDef, spacing = 4): [number, number][] {
  const out: [number, number][] = [bar.points[0]];
  for (let i = 1; i < bar.points.length; i++) {
    const [ax, ay] = bar.points[i - 1], [bx, by] = bar.points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / spacing));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/** Offsets [low, high] over which at least one clamp still holds the bar; beyond either end it is free. */
export function holdRange(bar: BarDef): [number, number] {
  const held = (o: number) => bar.clamps.some(([x, y]) => distToBar(bar, o, x, y) <= bar.width);
  let lo = 0, hi = 0;
  while (held(lo - 1) && lo > -5000) lo--;
  while (held(hi + 1) && hi < 5000) hi++;
  return [lo, hi];
}

export interface EngineOptions {
  /** How far a pin's tip may drift off what it straddles, as a fraction of that ring's tube (or bar's) thickness (R4). */
  slack?: number;
}

const MAX_STEP = 0.02;  // owners and blocked rings turn in steps no larger than this (radians)...
const BAR_STEP = 4;     // ...and bars slide in steps no larger than this (units), so nothing tunnels

export class Engine {
  readonly state: State;
  readonly rings: ReadonlyMap<string, RingDef>;
  readonly bars: ReadonlyMap<string, BarDef>;
  readonly pins: readonly PinDef[];
  private readonly slack: number;
  private readonly radial0 = new Map<string, number>();                 // each pin tip's starting offset from what it holds
  private readonly samples = new Map<string, [number, number][]>();     // bar id -> centre-line samples at offset 0
  private readonly range = new Map<string, [number, number]>();         // bar id -> offsets where it is still clamped

  /** Expects a level that passes lint (missing ids throw). */
  constructor(level: LevelDef, opts: EngineOptions = {}) {
    this.rings = new Map(level.rings.map((r) => [r.id, r]));
    this.bars = new Map((level.bars ?? []).map((b) => [b.id, b]));
    this.pins = level.pins;
    this.slack = opts.slack ?? PIN_SLACK;
    this.state = {
      gapAngle: Object.fromEntries(level.rings.map((r) => [r.id, wrap(r.gapAngle)])),
      offset: Object.fromEntries([...this.bars.keys()].map((id) => [id, 0])),
      present: new Set([...this.rings.keys(), ...this.bars.keys()]),
      detached: new Set(),
    };
    for (const b of this.bars.values()) {
      this.samples.set(b.id, samplesOf(b));
      this.range.set(b.id, holdRange(b));
    }
    for (const p of level.pins) this.radial0.set(p.id, this.radial(p));
  }

  /** Where the pin meets its held ring now (follows the owner's current angle). Rings only. */
  contact(pin: PinDef) {
    return contactAngle(pin, this.ring(pin.owner), this.ring(pin.held), this.state.gapAngle[pin.owner]);
  }

  /** R2: the held ring's gap covers the pin (a closed ring never does); for a bar, the bar has slid out from under it. */
  isClear(pin: PinDef) {
    const bar = this.bars.get(pin.held);
    if (bar) return this.radial(pin) > bar.width;
    const held = this.ring(pin.held);
    return held.gapHalf !== null && angDist(this.state.gapAngle[held.id], this.contact(pin)) <= held.gapHalf - pin.halfWidth;
  }

  /** R3: the owner and what it holds are present, and the pin is not detached. */
  isActive(pin: PinDef) {
    const s = this.state;
    return s.present.has(pin.owner) && s.present.has(pin.held) && !s.detached.has(pin.id);
  }

  /** R4: true if the ring turns freely; false if it owns an engaged pin and can only nudge a few degrees. */
  canRotate(id: string) {
    return !this.pins.some((p) => p.owner === id && this.isActive(p) && !this.isClear(p));
  }

  /** R6: every active pin touching the ring (owned or holding it) is clear. True when there are none. */
  isFree(id: string) {
    return this.pins.every((p) => !(p.owner === id || p.held === id) || !this.isActive(p) || this.isClear(p));
  }

  /** R8: every ring is gone (leftover bars do not count). */
  isComplete() {
    return ![...this.state.present].some((id) => this.rings.has(id));
  }

  /** Bar ids that are still on the board. */
  presentBars() {
    return [...this.bars.keys()].filter((id) => this.state.present.has(id));
  }

  /** Independent copy of the current state (for search and undo). */
  snapshot(): State {
    const s = this.state;
    return { gapAngle: { ...s.gapAngle }, offset: { ...s.offset }, present: new Set(s.present), detached: new Set(s.detached) };
  }

  /** Go back to a snapshot. */
  restore(snap: State) {
    Object.assign(this.state.gapAngle, snap.gapAngle);
    Object.assign(this.state.offset, snap.offset);
    this.state.present = new Set(snap.present);
    this.state.detached = new Set(snap.detached);
  }

  /**
   * R1/R4/R5/R6: turn a ring by `delta` (or as far as its engaged pins and any bars let it), then let
   * free rings depart. A turn that is cut short reports `locked`; one that cannot move at all returns ok: false.
   */
  rotateBy(id: string, delta: number): MoveResult {
    const s = this.state;
    if (!s.present.has(id) || !this.rings.has(id)) return { ok: false, reason: 'gone', events: [] };
    const events: EngineEvent[] = [];
    let moved = 0;
    let left = delta;
    while (Math.abs(left) > 1e-12 && s.present.has(id)) {
      // While pins or bars can stop the ring, turn in small steps; otherwise the rest in one go.
      const owned = this.pins.filter((p) => p.owner === id && this.isActive(p));
      const bars = this.barsNear(id);
      const stubs = this.freeStubsNear(id);
      const want = owned.length || bars.length || stubs.length ? Math.sign(left) * Math.min(MAX_STEP, Math.abs(left)) : left;
      const done = this.within((t) => (s.gapAngle[id] = wrap(s.gapAngle[id] + t)), want, () =>
        owned.every((p) => !this.isActive(p) || this.isClear(p) || this.drift(p) <= this.slackOf(p)) &&
        bars.every((b) => !this.hits(id, b)) &&
        stubs.every((p) => !this.stubHits(p)));
      moved += done;
      left -= want;
      for (const p of owned) if (this.isActive(p) && this.drift(p) > this.slackOf(p)) s.detached.add(p.id); // R5: out through the gap
      events.push(...this.departures());
      if (done !== want) {
        events.push({ type: 'locked', id });
        break;
      }
    }
    return this.finish(id, delta, moved, events);
  }

  /** 6.3b: slide a bar along its track by `delta` (or until a ring tube is in the way). Pulled clear of its clamps, it departs. */
  slideBy(id: string, delta: number): MoveResult {
    const s = this.state;
    const bar = this.bars.get(id);
    if (!bar || !s.present.has(id)) return { ok: false, reason: 'gone', events: [] };
    const [lo, hi] = this.range.get(id)!;
    const events: EngineEvent[] = [];
    let moved = 0;
    let left = delta;
    while (Math.abs(left) > 1e-9 && s.present.has(id)) {
      const want = Math.sign(left) * Math.min(BAR_STEP, Math.abs(left));
      const others = this.presentBars().filter((b) => b !== id);
      const done = this.within((t) => (s.offset[id] += t), want, () =>
        ![...this.rings.keys()].some((r) => s.present.has(r) && this.hits(r, id)) &&
        !others.some((b) => this.barsTouch(id, b)));
      moved += done;
      left -= want;
      if (s.offset[id] < lo || s.offset[id] > hi) {
        s.present.delete(id);
        events.push({ type: 'departed', id });
      }
      events.push(...this.departures()); // a ring whose pin hooked this bar may now be free
      if (done !== want) {
        events.push({ type: 'locked', id });
        break;
      }
    }
    return this.finish(id, delta, moved, events);
  }

  /** A bomb: the ring is gone at once, with its own pins; rings that only it held leave after it. */
  destroy(id: string): MoveResult {
    if (!this.state.present.has(id) || !this.rings.has(id)) return { ok: false, reason: 'gone', events: [] };
    this.state.present.delete(id);
    return this.finish(id, 0, 0, [{ type: 'departed', id }]);
  }

  /** Apply `move(want)` if `ok()` afterwards holds; otherwise bisect for the largest amount that does. Returns the amount applied. */
  private within(move: (t: number) => void, want: number, ok: () => boolean) {
    move(want);
    if (ok()) return want;
    move(-want);
    let lo = 0, hi = want;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      move(mid);
      if (ok()) lo = mid;
      else hi = mid;
      move(-mid);
    }
    move(lo);
    return lo;
  }

  private finish(id: string, delta: number, moved: number, events: EngineEvent[]): MoveResult {
    events.push(...this.departures()); // also after a zero move
    if (!moved && delta) return { ok: false, reason: 'locked', events: [{ type: 'locked', id }] };
    if (events.some((e) => e.type === 'departed') && this.isComplete()) events.push({ type: 'levelComplete' });
    return { ok: true, events };
  }

  /**
   * R10 (2026-12-06): a free shackle is solid. A pin that grips nothing any more (its held ring has
   * gone, or it slid out through the gap) stays on its owner and may not sit in another ring's tube,
   * except in that ring's gap: turning its owner stops when its clip meets a tube, and so does turning
   * a ring whose tube would close onto it.
   */
  stubHits(pin: PinDef) {
    const owner = this.ring(pin.owner);
    const [x, y] = pinEnd(pin, owner, this.state.gapAngle[owner.id]);
    for (const id of this.state.present) {
      const o = this.rings.get(id);
      if (!o || o.id === owner.id || Math.abs(Math.hypot(x - o.cx, y - o.cy) - o.r) > o.tube) continue; // not on its tube
      if (o.gapHalf !== null && angDist(this.state.gapAngle[o.id], Math.atan2(y - o.cy, x - o.cx)) <= o.gapHalf - pin.halfWidth) continue; // in its gap
      return true;
    }
    return false;
  }

  /** Free shackles that turning ring `id` could run into: its own, and others' resting near its circle. */
  private freeStubsNear(id: string) {
    const r = this.ring(id);
    return this.pins.filter((p) => {
      if (!this.state.present.has(p.owner) || this.isActive(p)) return false;
      if (p.owner === id) return true;
      const [x, y] = pinEnd(p, this.ring(p.owner), this.state.gapAngle[p.owner]);
      return Math.abs(Math.hypot(x - r.cx, y - r.cy) - r.r) <= r.tube + 1;
    });
  }

  /** Does bar `barId` overlap ring `ringId`'s tube (anywhere but its gap) right now? */
  hits(ringId: string, barId: string) {
    const r = this.ring(ringId);
    const bar = this.bars.get(barId)!;
    const o = this.state.offset[barId];
    const ox = o * Math.cos(bar.axis), oy = o * Math.sin(bar.axis);
    const band = r.tube + bar.width;
    if (!this.reaches(r, bar, o, band)) return false;
    const room = r.gapHalf === null ? -1 : r.gapHalf - band / r.r; // the bar's edges must clear the tube ends
    const g = this.state.gapAngle[ringId];
    for (const [x, y] of this.samples.get(barId)!) {
      const px = x + ox - r.cx, py = y + oy - r.cy;
      if (Math.abs(Math.hypot(px, py) - r.r) < band && (room < 0 || angDist(Math.atan2(py, px), g) > room)) return true;
    }
    return false;
  }

  /**
   * R11 (2026-12-06): bars are solid to each other. Do the drawn bodies of bars `a` and `b` overlap
   * right now? (Clamps never block anything, H1.)
   */
  barsTouch(a: string, b: string) {
    const A = this.bars.get(a)!, B = this.bars.get(b)!;
    const oa = this.state.offset[a], ob = this.state.offset[b];
    const band = (A.width + B.width) * BAR_LOOK;
    const ax = oa * Math.cos(A.axis), ay = oa * Math.sin(A.axis);
    const [x0, y0, x1, y1] = this.box(A, oa), [u0, v0, u1, v1] = this.box(B, ob);
    if (x0 > u1 + band || u0 > x1 + band || y0 > v1 + band || v0 > y1 + band) return false; // far apart
    return this.samples.get(a)!.some(([x, y]) => distToBar(B, ob, x + ax, y + ay) < band);
  }

  /** A bar's bounding box after sliding `o`: [minX, minY, maxX, maxY]. */
  private box(bar: BarDef, o: number) {
    const xs = bar.points.map(([x]) => x + o * Math.cos(bar.axis)), ys = bar.points.map(([, y]) => y + o * Math.sin(bar.axis));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  /** Cheap test first: can any part of the bar be within `band` of the ring's circle at all? */
  private reaches(r: RingDef, bar: BarDef, o: number, band: number) {
    const ox = o * Math.cos(bar.axis), oy = o * Math.sin(bar.axis);
    const far = Math.max(...bar.points.map(([x, y]) => Math.hypot(x + ox - r.cx, y + oy - r.cy)));
    return distToBar(bar, o, r.cx, r.cy) <= r.r + band && far >= r.r - band;
  }

  /** Present bars with some part inside this ring's tube band (they can stop it turning). */
  private barsNear(ringId: string) {
    const r = this.ring(ringId);
    return this.presentBars().filter((b) => {
      const bar = this.bars.get(b)!;
      const o = this.state.offset[b];
      if (!this.reaches(r, bar, o, r.tube + bar.width)) return false;
      const ox = o * Math.cos(bar.axis), oy = o * Math.sin(bar.axis);
      return this.samples.get(b)!.some(([x, y]) => Math.abs(Math.hypot(x + ox - r.cx, y + oy - r.cy) - r.r) < r.tube + bar.width);
    });
  }

  /** Signed distance of the pin's tip from its held ring's tube centre-line (unsigned distance to a held bar). */
  private radial(pin: PinDef) {
    const [x, y] = pinEnd(pin, this.ring(pin.owner), this.state.gapAngle[pin.owner]);
    const bar = this.bars.get(pin.held);
    if (bar) return distToBar(bar, this.state.offset[bar.id], x, y);
    const held = this.ring(pin.held);
    return Math.hypot(x - held.cx, y - held.cy) - held.r;
  }

  /** How far the tip has moved off what it holds since the start (traced levels may not start exactly on it). */
  private drift(pin: PinDef) {
    return Math.abs(this.radial(pin) - this.radial0.get(pin.id)!);
  }

  private slackOf(pin: PinDef) {
    return this.slack * (this.bars.get(pin.held)?.width ?? this.ring(pin.held).tube);
  }

  /** R6: depart every free ring, repeating until nothing changes (a departure can free others). */
  private departures(): EngineEvent[] {
    const order: EngineEvent[] = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of [...this.state.present]) {
        if (!this.rings.has(id) || !this.isFree(id)) continue;
        this.state.present.delete(id);
        order.push({ type: 'departed', id });
        changed = true;
      }
    }
    return order;
  }

  private ring(id: string) {
    const r = this.rings.get(id);
    if (!r) throw new Error(`Unknown ring "${id}"`);
    return r;
  }
}
