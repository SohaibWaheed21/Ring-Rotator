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

**R4. Turning an owner: pins slide, then jam** [confirmed: E1, F1, F2, G1 (2026-11-26)]. A pin's tip follows its owner's *current* angle. Because every pin lies on the line between the two centres, turning the owner a little slides the tip *along* the held ring's tube. The tip may drift at most `PIN_SLACK` x (held tube thickness) off that tube; past that it jams (F2: "collides with the inner layer"). So:
- A ring whose owned pins are all clear (or that owns none) turns freely.
- A ring that owns an engaged pin can only **nudge** a few degrees (about 6 on our boards, moving its pins about 9 degrees along the held rings), then stops and reports `locked` (G1a, G1b: "slightly nudges").
- A nudge can push a pin into a nearby gap, which clears it and can free rings (G1c: "yes").
Owner turns are evaluated in small steps (at most 0.02 rad) so a tip can never jump through a tube.

**R5. Detaching** [follows from R4]. When an owner turns and a *clear* pin's tip leaves the held tube (it passes out through the gap, drifting more than the slack), that pin is added to `state.detached` permanently.

**Shackles (2026-12-03):** pins stay in place until the ring they hold has gone; they break (a small burst) just after it shatters. A freed pin still grips again if the gap turns away (E3 not confirmed otherwise).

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

**R10. A free shackle is solid (2026-12-06, developer's call, not yet checked in the reference).** A pin whose held ring has left still sticks out of its owner ring (shackles stay until their ring leaves). When the owner turns, that empty shackle cannot pass through another present ring's tube: the turn stops at contact, unless the shackle meets that ring's gap. A ring also cannot turn its tube onto such a shackle. Shipped levels were re-checked: those that became unsolvable were remade one step harder (levelgen).

**R11. Bars are solid to each other (2026-12-06, developer's call after reference level 41; not yet checked in the reference).** A sliding bar stops where its drawn body meets another present bar's drawn body (drawn thickness = `bar.width * BAR_LOOK`, so they never sink into each other on screen), and only moves on once the other bar has slid out of the way or left. Clamps still never block anything (H1). A level may not start with two bars overlapping (lint). Chapter 4 builds sliding-bar puzzles on this: latches (an L-bar blocked by a bolt), locks (bolt plus keeper) and vises (bolts at both ends). All earlier levels were re-checked and still solve.

### 6.3b Slide bars and stop rods (M6; confirmed by G2, G3, G4, 2026-11-26; built in M6 part 2)
- **One object, two looks.** A *bar* (straight, L or U shaped) and a *stop rod* (short, straight, grey) are the same thing (grey rods behave exactly like coloured bars, H2): a rigid piece held on a straight **track** by fixed guides (*clamps*, also called *shackles*). The guides do not lock anything (G4) and never block a ring or another piece, also after their piece has left (H1); they only keep the piece on its track.
- **Moving it.** The player drags the piece along its track, **either direction** (G2e, G3a).
- **Collisions, both ways.** A piece and a ring tube cannot pass through each other. A piece can only cross a ring's circle where that ring's gap is; turning the ring's gap onto the piece lets it pass (G3b). A ring cannot turn if its tube would hit a piece (G3c); while a piece lies across its circle, the ring can only turn as long as its gap stays around the piece (this is the "stop" effect).
- **Release.** Once the piece is pulled clear of its guides it is free and **shatters** like a departing ring (G2e). Planned: the level is complete when all rings are gone (pieces left over are cleared automatically, as the guide shows bars removed after the last ring).
- **Rings and pieces.** A ring may fly away while a piece is still inside it, as long as they do not collide (G3e). A ring's stub can hook a piece instead of a ring (reference Level 16); such a pin is **clear once the piece has slid out from under the stub**, and the ring leaves at once if nothing else holds it (G3f, confirmed by H3).
- **Built as** `BarDef { points, width, axis, clamps }` and the move `{ bar, offset }` (`Engine.slideBy`). Collision is sampled along the piece; the piece is released once its offset leaves the range its clamps cover (`holdRange`). Not modelled yet: piece against piece, and piece against a pin stub. Generated levels from 12 on add stop rods between two neighbouring rings, and every rod level's solution must slide a rod at least once.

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
| `PIN_SLACK` | 0.15 (fraction of the held tube thickness) | how far a pin tip may drift off its held tube; sets how far an engaged owner can nudge (R4, R5). Behaviour confirmed by G1, size estimated |
| `ROTATION_MODE` | `'free'` | confirmed by E2: follows the finger around the centre, both directions, stays where released |

### 6.6 Level lint rules (also run by the tools)
- Every pin's `owner` and `held` exist and differ.
- The stub's far end lies within `tube` of the held ring's circle.
- **No pin may hold a closed ring** (it could never be cleared) (?).
- No ring starts departable (R6 true at start).
- No two rings overlap in a way that blocks the tube geometry (warn only).
- Bars: at least 2 points and 1 clamp, every clamp on the bar, no bar starting inside a ring's tube.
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

