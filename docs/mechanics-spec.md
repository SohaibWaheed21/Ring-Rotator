<!-- Copy of gameplan.md Section 6. Keep in sync: edit here and in gameplan.md together. -->

## 6. Game mechanics specification (v2)

Confidence tags: **[confirmed]** seen in the game or stated by the reference guide; **[inferred]** consistent with all evidence but not directly stated; **(?)** unknown, implement behind a policy.

### 6.1 Objects
- **Open ring** [confirmed]: a circle (the tube follows a circle) with a gap, roughly a 100 degree opening. It can rotate about its own centre, either direction, any amount, with no move limit.
- **Closed ring** [confirmed]: a full circle with no gap. It leaves only once everything holding it or hooked by it is cleared. Example: the centre ring in the developer's Level 11 screenshot.
- **Pin** (the developer calls these *hooks* or *shackles*) [confirmed]: a short stub fixed to one ring (the **owner**). Its far end straddles the tube of a different ring (the **held** ring), drawn as a small collar or crossbar around the tube. A pin hooks the two rings together.
- **Departure** [confirmed]: when a ring is free it flies away automatically, shatters into shards of its own colour, and the score counts up. No extra tap is needed.
- **Later mechanics (not needed for Level1 to Level5 A boards)**: stop pins (limit how far a ring can turn), latches locked by slide bars (a bar is moved along a track to unlock a ring), bombs (a ring with a countdown). Their exact behaviour is unknown (?). Do not implement them until Milestone 6.
- **Power-ups seen** [confirmed by the guide site]: Hint (highlights what to rotate), Hammer (tap an object to smash it), Firework (clears one random target). We will build **original** versions with original names and icons.

### 6.2 Geometry and data model
Engine space: x to the right, y up, angles in **radians, counter-clockwise positive**. The renderer converts to screen space (y down). "Clockwise" in text means a negative angle change.

```ts
// types.ts
export interface RingDef {
  id: string;
  cx: number; cy: number;      // centre
  r: number;                   // radius of the tube centre-line
  tube: number;                // tube radius (thickness)
  gapHalf: number | null;      // half-width of the gap in radians; null = closed ring
  gapAngle: number;            // initial world angle of the gap centre
  color: string;               // palette key, not a raw colour
}

export interface PinDef {
  id: string;
  owner: string;               // ring that carries the stub
  held: string;                // ring whose tube the pin straddles
  attach: number;              // angle on the OWNER, in the owner's local frame (0 = at the gap centre)
  len: number;                 // stub length from the owner's tube outward
  halfWidth: number;           // angular half-width the pin blocks on the held ring (radians)
}

export interface LevelDef { schema: 1; id: string; title?: string; rings: RingDef[]; pins: PinDef[]; }

export interface State {
  gapAngle: Record<string, number>;  // current world gap angle per ring
  present: Set<string>;              // rings still on the board
  detached: Set<string>;             // pin ids that no longer clasp anything
}
```

**Derived value:** `contactAngle(pin)` = the world angle, measured from the held ring's centre, of the stub's far end at the owner's **initial** angle. Compute it once at load. Lint (6.6) checks the stub end really lies on the held ring's tube.

**Helpers (`angles.ts`):**
```ts
const TAU = Math.PI * 2;
export const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
export const angDist = (a: number, b: number) => {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, TAU - d);          // 0 .. PI
};
```

### 6.3 The rules

**R1. Rotation.** The player drags a ring and it turns about its own centre (Section 8.4). The change in angle is applied to `state.gapAngle[ring]`.

**R2. A pin is *clear* when the held ring's gap covers it.**
```ts
isClear(pin) =
  held.gapHalf !== null &&
  angDist(state.gapAngle[held.id], contactAngle(pin)) <= held.gapHalf - pin.halfWidth
```
A closed ring is never clear.

**R3. A pin is *active* when** both its rings are still present AND the pin is not in `state.detached`.

**R4. Who may rotate (`canRotate`).** [inferred from the Level 11 recording; (?) see experiment E1] A ring may rotate only if **every active pin it owns is clear**. Rationale: an owned pin hooks another ring; rotating the owner would drag the stub off that ring's tube, so the stub must already be in the held ring's gap. This is consistent with the developer's report that rings with two or more hooks are not free; their wording about rings with a single hook is ambiguous, which is why experiment E1 exists.
**Confirmed (E1 + follow-ups F1/F2, 2026-11-26):** a ring that owns an engaged shackle cannot turn, even with just one (Level 1 ring 1 cannot be dragged; Level 4 ring 7 is blocked because its shackle collides with the inner side of ring 3's tube). Rings that are only *held* by shackles turn freely. So `'ownedPinsClear'` is correct and stays the default. The physical reason also explains R5: the stub can only swing out through the held ring's gap.
Implement as a swappable policy:
```ts
type RotationPolicy = 'ownedPinsClear' /* default */ | 'atMostOneOwnedPinEngaged';
```

**R5. Detaching.** Once an owner has turned away from its initial angle by more than `DETACH_ANGLE` (default 0.15 rad), its owned pins are added to `state.detached` permanently. (The stub has swung away from the held ring.)

**R6. Departure.** A ring departs when **every active pin touching it is clear**, where "touching" means pins it owns and pins that hook it. A ring with no active pins at all also departs. Departure is permanent and **automatic**; there is no separate tap. Resolve to a fixed point:
```ts
function resolveDepartures(): string[] {
  const order: string[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const ring of presentRings()) {
      const pins = activePinsTouching(ring);
      if (pins.every(isClear)) {           // true when there are none
        depart(ring);                      // removes it from state.present
        order.push(ring);
        changed = true;
      }
    }
  }
  return order;
}
```
A level must never start with a ring that already satisfies R6 (lint rule).

**R7. No dead ends.** Any rotation can be undone by rotating back, and departures only reduce constraints. (The developer confirmed there are no dead ends.)

**R8. Win.** The level is complete when `state.present` is empty.

**R9. Order emerges from the rules.** Outer rings must be cleared before the rings they hook can leave. Do not hard-code an order.

### 6.4 Move processing
```ts
rotateBy(ringId, delta): MoveResult {
  if (!present(ringId))   return { ok: false, reason: 'gone' };
  if (!canRotate(ringId)) return { ok: false, reason: 'locked' };   // renderer shakes the ring
  state.gapAngle[ringId] = wrap(state.gapAngle[ringId] + delta);
  updateDetached(ringId);                                           // R5
  const departed = resolveDepartures();                             // R6
  return { ok: true, events: [...departed.map(id => ({ type: 'departed', id }))] };
}
```
Emit events such as `locked`, `departed`, `levelComplete` so the renderer and audio stay decoupled.

### 6.5 Tunable constants (`config.ts`, all (?) until tuned against the real game)
| Name | Default | Meaning |
|---|---|---|
| `GAP_HALF` | 0.91 rad (about 52 degrees) | half-width of a ring's gap at the tube centre-line. Measured on reference boards; P2 confirmed one gap can clear two pins 90 degrees apart |
| `PIN_HALF_WIDTH` | 0.12 rad | angular half-width a pin blocks |
| `DETACH_ANGLE` | 0.15 rad | owner rotation after which its pins detach |
| `ROTATION_POLICY` | `'ownedPinsClear'` | see R4 |
| `ROTATION_MODE` | `'free'` | confirmed by E2: follows the finger around the centre, both directions, stays where released |

### 6.6 Level lint rules (also run by the tools)
- Every pin's `owner` and `held` exist and differ.
- The stub's far end lies within `tube` of the held ring's circle.
- **No pin may hold a closed ring** (it could never be cleared) (?).
- No ring starts departable (R6 true at start).
- No two rings overlap in a way that blocks the tube geometry (warn only).
- The solver (Section 10.3) finds at least one solution.

### 6.7 Golden replays (must pass; the developer supplies the geometry, see Section 7)
These sequences come from the reference guide's walkthroughs and agree with rules R1 to R8 (checked by hand).

- **G1 (Level1, A board):** two open rings 1 and 2; one pin owned by ring 1 hooking ring 2. Turn ring 2 half a turn so its gap faces the pin. Expected: rings 1 and 2 both depart in the same move; level complete.
- **G3 (Level3, A board):** four open rings. Ring 3 owns a pin hooking ring 1 and another hooking ring 4. Ring 2 owns a pin hooking ring 1.
  1. Turn ring 4 until its gap faces up. Expected departures: [4].
  2. Turn ring 1 clockwise until its gap faces up. Expected: [3].
  3. Turn ring 1 clockwise until its gap faces lower right. Expected: [1, 2]. Level complete.
  The order of rings listed inside one move is not significant (compare as sets).
  Extra checks (these follow from our rules; the developer should confirm both on the real game, because the guide does not cover them):
  - Ring 3 cannot rotate at the start (it owns two engaged pins).
  - Alternative order: turning ring 1 first so its gap covers ring 2's pin makes ring 2 depart alone ([2]), and ring 1 stays because its other pin is not clear. If the real game does not behave this way, rule R6 needs revisiting.
- **G1 to G5 on the reference boards:** replayed in `tests/reference.test.ts` against the private fixtures traced from `reference/Level1` to `Level5` (M4). Every step gives the guide's departures; see `docs/conformance-report.md`.

Note: the guide labels these walkthroughs as unconfirmed candidates. Treat a golden replay failing as a signal to investigate (the guide may be wrong, or our model may be), not as proof either way. The final arbiter is the real game on the developer's phone (Section 7.4).

### 6.8 Unknowns to resolve by experiment (Section 7.4)
Free vs snapped rotation; behaviour when dragging a locked ring; whether an owner with exactly one engaged pin may rotate; whether pins re-engage when a gap rotates away; the exact departure motion and timing; the score formula (the guide mentions a multiplier for consecutive first-try wins); stop pin, latch, slide bar and bomb details.

