// Engine: the game rules (gameplan Section 6) as pure, deterministic TypeScript.
// Game calls rotateBy() with pointer deltas; the returned events (locked, departed,
// levelComplete) drive the renderer, audio and UI. The renderer may read `state`
// and the query methods but must never change state. Same level + same moves =
// same result, always.
import { angDist, wrap } from './angles.ts';
import { DETACH_ANGLE, ROTATION_POLICY, type RotationPolicy } from './config.ts';
import type { EngineEvent, LevelDef, MoveResult, PinDef, RingDef, State } from './types.ts';

/** World position of a pin's far end, with the owner at its initial angle. */
export function pinEnd(pin: PinDef, owner: RingDef): [number, number] {
  const a = owner.gapAngle + pin.attach;
  const d = owner.r + pin.len;
  return [owner.cx + d * Math.cos(a), owner.cy + d * Math.sin(a)];
}

/** World angle, seen from the held ring's centre, where the pin straddles its tube. */
export function contactAngle(pin: PinDef, owner: RingDef, held: RingDef) {
  const [x, y] = pinEnd(pin, owner);
  return Math.atan2(y - held.cy, x - held.cx);
}

export interface EngineOptions {
  detachAngle?: number;
  rotationPolicy?: RotationPolicy;
}

export class Engine {
  readonly state: State;
  readonly rings: ReadonlyMap<string, RingDef>;
  readonly pins: readonly PinDef[];
  private readonly contact = new Map<string, number>();
  private readonly detachAngle: number;
  private readonly policy: RotationPolicy;

  /** Expects a level that passes lint (missing ring ids throw). */
  constructor(level: LevelDef, opts: EngineOptions = {}) {
    this.rings = new Map(level.rings.map((r) => [r.id, r]));
    this.pins = level.pins;
    this.detachAngle = opts.detachAngle ?? DETACH_ANGLE;
    this.policy = opts.rotationPolicy ?? ROTATION_POLICY;
    for (const p of level.pins) this.contact.set(p.id, contactAngle(p, this.ring(p.owner), this.ring(p.held)));
    this.state = {
      gapAngle: Object.fromEntries(level.rings.map((r) => [r.id, wrap(r.gapAngle)])),
      present: new Set(this.rings.keys()),
      detached: new Set(),
    };
  }

  /** R2: the held ring's gap covers the pin. A closed ring is never clear. */
  isClear(pin: PinDef) {
    const held = this.ring(pin.held);
    return held.gapHalf !== null &&
      angDist(this.state.gapAngle[held.id], this.contact.get(pin.id)!) <= held.gapHalf - pin.halfWidth;
  }

  /** R3: both rings present and the pin not detached. */
  isActive(pin: PinDef) {
    const s = this.state;
    return s.present.has(pin.owner) && s.present.has(pin.held) && !s.detached.has(pin.id);
  }

  /** R4: may this ring turn? Depends on the rotation policy. */
  canRotate(id: string) {
    const engaged = this.pins.filter((p) => p.owner === id && this.isActive(p) && !this.isClear(p)).length;
    return this.policy === 'ownedPinsClear' ? engaged === 0 : engaged <= 1;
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

  rotateBy(id: string, delta: number): MoveResult {
    const s = this.state;
    if (!s.present.has(id)) return { ok: false, reason: 'gone', events: [] };
    if (!this.canRotate(id)) return { ok: false, reason: 'locked', events: [{ type: 'locked', id }] };
    s.gapAngle[id] = wrap(s.gapAngle[id] + delta);
    this.updateDetached(id);
    const events: EngineEvent[] = this.resolveDepartures().map((d) => ({ type: 'departed', id: d }));
    if (events.length && this.isComplete()) events.push({ type: 'levelComplete' });
    return { ok: true, events };
  }

  /** R5: once the owner has turned far enough from its start, its pins are gone for good. */
  private updateDetached(id: string) {
    if (angDist(this.state.gapAngle[id], this.ring(id).gapAngle) <= this.detachAngle) return;
    for (const p of this.pins) if (p.owner === id) this.state.detached.add(p.id);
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
