// Engine: the game rules (gameplan Section 6) as pure, deterministic TypeScript.
// Game calls rotateBy() with pointer deltas; the returned events (locked, departed,
// levelComplete) drive the renderer, audio and UI. The renderer may read `state`
// and the query methods but must never change state. Same level + same moves =
// same result, always.
import { angDist, wrap } from './angles.ts';
import { PIN_SLACK } from './config.ts';
import type { EngineEvent, LevelDef, MoveResult, PinDef, RingDef, State } from './types.ts';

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

export interface EngineOptions {
  /** How far a pin's tip may drift off its held ring's tube, as a fraction of that tube's thickness (R4). */
  slack?: number;
}

/** Owners turn in steps no larger than this, so a pin cannot jump through a tube. */
const MAX_STEP = 0.02;

export class Engine {
  readonly state: State;
  readonly rings: ReadonlyMap<string, RingDef>;
  readonly pins: readonly PinDef[];
  private readonly slack: number;
  private readonly radial0 = new Map<string, number>(); // each pin tip's starting offset from its held tube

  /** Expects a level that passes lint (missing ring ids throw). */
  constructor(level: LevelDef, opts: EngineOptions = {}) {
    this.rings = new Map(level.rings.map((r) => [r.id, r]));
    this.pins = level.pins;
    this.slack = opts.slack ?? PIN_SLACK;
    this.state = {
      gapAngle: Object.fromEntries(level.rings.map((r) => [r.id, wrap(r.gapAngle)])),
      present: new Set(this.rings.keys()),
      detached: new Set(),
    };
    for (const p of level.pins) this.radial0.set(p.id, this.radial(p));
  }

  /** Where the pin meets its held ring now (follows the owner's current angle). */
  contact(pin: PinDef) {
    return contactAngle(pin, this.ring(pin.owner), this.ring(pin.held), this.state.gapAngle[pin.owner]);
  }

  /** R2: the held ring's gap covers the pin. A closed ring is never clear. */
  isClear(pin: PinDef) {
    const held = this.ring(pin.held);
    return held.gapHalf !== null && angDist(this.state.gapAngle[held.id], this.contact(pin)) <= held.gapHalf - pin.halfWidth;
  }

  /** R3: both rings present and the pin not detached. */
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

  /** R8 */
  isComplete() {
    return this.state.present.size === 0;
  }

  /** Independent copy of the current state (for search and undo). */
  snapshot(): State {
    const s = this.state;
    return { gapAngle: { ...s.gapAngle }, present: new Set(s.present), detached: new Set(s.detached) };
  }

  /** Go back to a snapshot. */
  restore(snap: State) {
    Object.assign(this.state.gapAngle, snap.gapAngle);
    this.state.present = new Set(snap.present);
    this.state.detached = new Set(snap.detached);
  }

  /**
   * R1/R4/R5/R6: turn a ring by `delta` (or as far as its engaged pins let it), then let free rings
   * depart. A turn that is cut short reports `locked`; one that cannot move at all returns ok: false.
   */
  rotateBy(id: string, delta: number): MoveResult {
    const s = this.state;
    if (!s.present.has(id)) return { ok: false, reason: 'gone', events: [] };
    const events: EngineEvent[] = [];
    let moved = 0;
    let left = delta;
    while (Math.abs(left) > 1e-12 && s.present.has(id)) {
      // While the ring still has pins on other rings, turn in small steps; after that, the rest in one go.
      const owned = this.pins.filter((p) => p.owner === id && this.isActive(p));
      const want = owned.length ? Math.sign(left) * Math.min(MAX_STEP, Math.abs(left)) : left;
      const done = this.turnWithin(id, want, owned);
      moved += done;
      left -= want;
      for (const p of owned) if (this.isActive(p) && this.drift(p) > this.slackOf(p)) s.detached.add(p.id); // R5: out through the gap
      events.push(...this.resolveDepartures().map((d): EngineEvent => ({ type: 'departed', id: d })));
      if (done !== want) {
        events.push({ type: 'locked', id });
        break;
      }
    }
    events.push(...this.resolveDepartures().map((d): EngineEvent => ({ type: 'departed', id: d }))); // also after a zero move
    if (!moved && delta) return { ok: false, reason: 'locked', events: [{ type: 'locked', id }] };
    if (events.some((e) => e.type === 'departed') && this.isComplete()) events.push({ type: 'levelComplete' });
    return { ok: true, events };
  }

  /** Turn by up to `want`, as far as every engaged owned pin can slide (each within its slack). Returns the amount turned. */
  private turnWithin(id: string, want: number, owned: PinDef[]) {
    const s = this.state;
    const from = s.gapAngle[id];
    const fits = (t: number) => {
      s.gapAngle[id] = wrap(from + t);
      return owned.every((p) => !this.isActive(p) || this.isClear(p) || this.drift(p) <= this.slackOf(p));
    };
    if (fits(want)) return want;
    let lo = 0, hi = want; // bisect for the furthest allowed turn
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    fits(lo);
    return lo;
  }

  /** Signed distance of the pin's tip from its held ring's tube centre-line. */
  private radial(pin: PinDef) {
    const held = this.ring(pin.held);
    const [x, y] = pinEnd(pin, this.ring(pin.owner), this.state.gapAngle[pin.owner]);
    return Math.hypot(x - held.cx, y - held.cy) - held.r;
  }

  /** How far the tip has moved off the held tube since the start (traced levels may not start exactly on it). */
  private drift(pin: PinDef) {
    return Math.abs(this.radial(pin) - this.radial0.get(pin.id)!);
  }

  private slackOf(pin: PinDef) {
    return this.slack * this.ring(pin.held).tube;
  }

  /** R6: depart every free ring, repeating until nothing changes (a departure can free others). */
  private resolveDepartures() {
    const order: string[] = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of [...this.state.present]) {
        if (!this.isFree(id)) continue;
        this.state.present.delete(id);
        order.push(id);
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
