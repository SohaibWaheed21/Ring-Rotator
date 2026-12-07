# GAMEPLAN.md: RingLoop (working codename)

> Version 1, written 2026-11-21. Owner: Sohaib. Written to be handed to an AI coding agent (Antigravity) and read by the developer.
> The codename `RingLoop` is a placeholder. Keep it in ONE constant (`GAME_TITLE`) so it can be renamed later.

---

## 0. How to use this file

1. Read the whole file before writing any code.
2. Work **one milestone at a time** (Section 12). At the end of each milestone: run the tests, run the app, summarize what was done, list any deviations from this plan, then **stop and wait for the developer's review**. Do not start the next milestone on your own.
3. **Section 6 is the source of truth for the game rules.** If your code, a reference level, or the developer's observation disagrees with it, do not silently change either. Report the conflict and propose an edit to Section 6.
4. Anything tagged **(?)** is unverified. Implement it behind a named config value or policy object so it can be changed in one place.
5. The developer will provide reference-level information labelled `Level1`, `Level2`, ... `Level5` (Section 7 and Appendix A). **Never fetch, scrape or download data from the reference game's website or app yourself.** Only use what the developer puts in the `reference/` folder.
6. If something is blocked on a question only the developer can answer, ask it, and continue with unblocked work.

---

## 1. Goal

Build an original, polished, lightweight **ring-puzzle game** for the browser (HTML5), inspired by the mechanics of *Rotate Rings* (a mobile game by Nebula Studio). The player rotates interlocked, hooked rings so their gaps line up and the rings fly free, in the right order, until the board is clear.

- Commercial intent: browser-game portals first (itch.io for testing, then CrazyGames and/or Poki), mobile (Android/iOS) only if the game gains traction.
- Original art, colours, sounds, UI, branding and **levels**. The mechanics may be similar; the content must be ours.
- Must run well on weak hardware (see Section 11).

### What we are NOT building yet
Backend, accounts, leaderboards, cloud saves, multiplayer, in-app purchases, real ad integrations (only the adapter interface). These come after the gameplay is proven fun.

---

## 2. Hard constraints and IP policy

### 2.1 Do not copy
- Original source code, 3D models or artwork, logo, name or branding.
- Sounds or music.
- Proprietary UI designs (screen layout, icons, power-up artwork, the reference game's beige-paper look and its specific colour set).
- **Exact level layouts.** Our shipped levels are original (Section 10).

### 2.2 What we may reuse
Game *mechanics* (rotate a ring, pins hook other rings, a ring leaves when its gap clears the pins), and general pacing ideas such as "start with two rings, add complexity slowly".

### 2.3 Reference levels: the one narrow exception
For the sole purpose of **checking that our mechanics are implemented accurately**, the developer will recreate the **first five levels (Level1 to Level5, the small "A" boards)** as **private test fixtures**. Rules:

- They live ONLY in `reference/` (raw material) and `fixtures/reference/` (converted fixtures). Both folders are listed in `.gitignore`.
- They are **never** part of the shipped game, never in `src/levels/`, never in `public/`, never in a build, never in a screenshot or promo.
- A build guard (Section 7.5) must fail the production build if reference material appears in `dist/`.
- Approximate geometry is fine. What must match is the **topology** (which ring owns which pin on which ring) and the **order in which rings can leave**.
- Do **not** extend this to Level6 or beyond, or to the large "I/J" boards, unless the developer explicitly says so in writing.

---

## 3. Developer profile and working rules for the agent

**Developer:** BS Software Engineering student. Comfortable with C++, Java, JavaScript, web development, React/Next.js/Node basics, data structures and algorithms. **New to Babylon.js and to game development.** Prefers straightforward, practical explanations.

**Machine:** HP EliteBook 840 G3, Intel Core i7-6600U, Intel HD Graphics 520 (no dedicated GPU), Windows 10 Pro. Treat this as the performance target. Give shell commands that work in PowerShell.

**Rules for the agent:**
- Put a short header comment at the top of every file explaining its purpose and how it talks to other modules.
- Give complete, working code (not fragments) and step-by-step run instructions.
- Explain unfamiliar game-development ideas briefly the first time they appear.
- When debugging, find the actual cause. Do not make random changes.
- Do not add a framework or dependency without saying why it is needed. No React, Next.js, Express or MongoDB (this is a client-side game).
- Keep code consistent with the architecture in Section 5.
- Prefer small, reviewable commits; one logical change each.
- Never weaken a test to make it pass. If a test is wrong, say so and explain.

---

## 4. Tech stack

| Tool | Use |
|---|---|
| TypeScript (strict mode) | All code |
| Vite | Dev server and production build |
| Babylon.js (`@babylonjs/core`, imported as ES modules so unused parts are tree-shaken) | Rendering and input |
| Vitest | Unit and replay tests for the engine |
| Howler.js | Audio (Milestone 8) |
| HTML/CSS | Menus, HUD, overlays |
| fast-check (optional, dev only) | Property-based tests; justify when adding |

Use the current stable versions at install time and let `package.json` record them.

**Setup commands (PowerShell):**
```powershell
npm create vite@latest ringloop -- --template vanilla-ts
cd ringloop
npm install
npm install @babylonjs/core
npm install -D vitest
```

### 4.1 A note on 2D vs 3D (decision gate at Milestone 2)
From the reference screenshots and recording, the reference game plays on a **single flat plane with a fixed front-on camera**; rings rotate about the axis pointing at the viewer. So:
- The **engine is 2D geometry** (angles and distances in a plane).
- The **renderer** uses Babylon.js with an **orthographic camera**. The look was 3D metallic rings until M7; on 2026-11-28 the developer switched to a bright, outlined "toy plastic" look for kids (see docs/ui-plan.md).
- Because engine and renderer are separate (Section 5), the renderer can be swapped for Canvas2D/PixiJS if Babylon proves too heavy. **Gate:** at the end of Milestone 2, report the production bundle size (gzipped) and the frame rate of the Milestone 1 scene on the target laptop. Suggested self-imposed targets: under about 2 MB gzipped JS and a steady 60 fps at 1280x720. If either is badly missed, stop and present options.

---

## 5. Architecture

### 5.1 Folder structure
```
ringloop/
├── docs/
│   ├── mechanics-spec.md          # copy of Section 6, kept up to date
│   └── conformance-report.md      # written in Milestone 4
├── public/                        # shipped static assets only (never reference material)
├── reference/                     # PRIVATE, gitignored: raw LevelN material from the developer
├── fixtures/reference/            # PRIVATE, gitignored: converted level1.json ... level5.json
├── src/
│   ├── engine/                    # PURE TypeScript. No DOM, no Babylon.
│   │   ├── types.ts               # RingDef, PinDef, LevelDef, State, MoveResult, EngineEvent
│   │   ├── angles.ts              # wrap, angDist, gapCovers
│   │   ├── config.ts              # tunable constants and policies
│   │   ├── Engine.ts              # state + rotateBy + departures
│   │   ├── lint.ts                # level lint rules
│   │   └── solver.ts              # solvability search (also used by tools/)
│   ├── render/                    # Babylon only. Reads engine state, never mutates it.
│   │   ├── SceneManager.ts
│   │   ├── RingMesh.ts            # builds arc-tube meshes
│   │   ├── PinMesh.ts
│   │   ├── Effects.ts             # departure slide + shatter shards
│   │   └── Materials.ts
│   ├── input/
│   │   └── RotationController.ts  # pointer -> ring pick -> angle delta
│   ├── game/
│   │   ├── Game.ts                # glue: input -> engine -> render/audio/ui
│   │   └── Score.ts
│   ├── ui/                        # DOM overlay: HUD, menus, win screen
│   ├── levels/                    # ORIGINAL levels only: level-001.json ...
│   │   ├── LevelLoader.ts
│   │   └── registry.ts
│   ├── platform/
│   │   ├── PlatformAdapter.ts
│   │   └── LocalAdapter.ts        # Poki/CrazyGames adapters are added in Milestone 9
│   ├── storage/
│   │   └── SaveManager.ts
│   └── main.ts
├── tools/                         # dev-only: solver CLI, level lint, generator, editor
├── tests/
├── scripts/check-no-reference.mjs
├── index.html
├── editor.html                    # dev-only, excluded from production build
└── package.json
```

### 5.2 Dependency rules (enforce them)
- `engine/` imports nothing from `render/`, `ui/`, `game/`, the DOM or Babylon. Add a test that scans `src/engine/**` for forbidden imports.
- `render/` reads engine state and engine events. It **never** changes engine state.
- Only `game/` connects the layers.
- `levels/registry.ts` must never import from `fixtures/`.

### 5.3 Data flow
```
Pointer events
  -> RotationController (picks a ring, computes angle delta)
  -> engine.rotateBy(ringId, delta)
       returns MoveResult { ok, reason?, events[] }
  -> Game
       -> Renderer: update ring angles, play departure animations
       -> Score, Audio, UI, SaveManager
```
The engine is deterministic: the same level plus the same list of moves always gives the same result. No physics simulation decides solvability.

---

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

---

## 7. Reference-game conformance (Level1 to Level5)

### 7.1 Purpose
Prove that our rule engine behaves like the real game on the first five levels. This is a **test activity**, not content creation.

### 7.2 What the developer provides
For each of `Level1` ... `Level5`, in `reference/LevelN/` (Appendix A): the board diagram image, the scraped page data (ring table, pin relationships, candidate steps), and optionally the developer's own notes or a screen recording. Use the small **A board** unless told otherwise.

The developer's screen recording of Level 11 (a longer level) is also useful as a **motion and timing reference** only (how a ring glows when touched, how departure and shatter look, how the score counts up). It is not a level to recreate.

### 7.3 Converting a reference level into a private fixture
1. Read `reference/LevelN/` and list what you found. Ask if something is missing.
2. Build the **topology** from the data: rings (open or closed), pins (owner to held).
3. Estimate approximate geometry from the diagram: ring centres, radii, initial gap angles, pin attach angles. The dev editor (Milestone 4) shows the diagram semi-transparent behind the canvas so the developer can drag and adjust until it looks right.
4. Write `fixtures/reference/levelN.json` using the normal schema plus `"fixtureOnly": true`.
5. Write a replay test that applies the known walkthrough (if any) and asserts the departure order.
6. If no verified walkthrough exists (Level2, Level4, Level5 may only have partial or candidate steps), run the solver (Section 10.3) to find a solution, then give the developer the move list to **try on the real game**. If it works there, that is evidence the model matches. The developer should also try a few alternative orders the engine says are impossible, to confirm the real game refuses them too.

### 7.4 Experiments the developer runs on the real game
Report results in `reference/experiments.md`; the agent updates Section 6 and `docs/mechanics-spec.md` from them.

| # | Question | Why it matters |
|---|---|---|
| E1 | Drag a ring that owns one engaged pin, and one that owns two. Does it rotate, refuse (shake), or drag the pin? | Decides rule R4 and `ROTATION_POLICY` |
| E2 | Does the ring follow the finger's angle around the ring centre, or a straight swipe? Does it stay at any angle or snap on release? | Input design, `ROTATION_MODE` |
| E3 | Gap covers a pin but other pins still engaged. Rotate the gap away again. Anything change? | Whether pins re-engage |
| E4 | When a ring departs: which direction does it move, how far, how long before shattering? | Animation spec |
| E5 | Note the score after each ring on Level1 to Level5, and with or without a first-try win streak. | Score design (we will invent our own numbers) |
| E6 | Tap a ring without moving it. Highlight? Sound? | Feedback design |
| E7 | What do Hint, Hammer and Firework each do exactly, and how many are given? | Original power-ups |
| E8 | Is there undo or restart? Where? | UI scope |

### 7.5 Guardrails (build must fail if violated)
- `.gitignore` lists `reference/` and `fixtures/reference/`.
- `scripts/check-no-reference.mjs` runs after `npm run build` and **fails** if `dist/` contains any file or string from the reference folders (check for the fixture ids and a marker string `"fixtureOnly"`).
- A test asserts `src/levels/registry.ts` does not import from `fixtures/`.
- Fixtures are loaded only from tests and the dev editor, never from `main.ts`.

### 7.6 Deliverable: `docs/conformance-report.md`
A table, one row per mechanic: **matches**, **deviates** (with the fix) or **unknown**, each with evidence (replay test name, experiment id, or recording timestamp).

---

## 8. Rendering specification

### 8.1 Camera and scene
- Babylon `ArcRotateCamera` or `FreeCamera` in **orthographic** mode, looking straight down the z axis. Fit the level's bounding box with margin; support portrait and landscape.
- Cap `devicePixelRatio` (for example at 1.5) and handle resize.
- No real-time shadows. No post-processing in the baseline (a very subtle optional effect can be evaluated in Milestone 8).

### 8.2 Ring meshes
- Build each open ring as a **tube along an arc path** from one gap end to the other (about 64 segments, 12 to 20 radial segments), with rounded end caps (small spheres or a cap mode). Closed ring = full circle path.
- Reuse geometry and materials wherever rings share a radius and tube. Freeze materials and world matrices for static objects.
- Material: glossy **metallic** look (PBR metallic-roughness, metallic near 1, roughness around 0.25 to 0.4) with a lightweight environment for reflections. Keep the environment asset tiny and licence-clean (generate it procedurally or use CC0; record the licence). Provide a `StandardMaterial` fallback with a specular highlight if PBR is too slow on the target laptop.
- **Original palette** only (Section 9.3).

### 8.3 Pins
A small stub from the owner's tube to the held ring, ending in a collar that wraps the held tube (a short box or torus segment plus an outer and inner plate). Pins follow their owner while engaged and are removed when detached or when either ring departs.

### 8.4 Input
- Use pointer events (mouse and touch). Set `touch-action: none` on the canvas.
- **Picking:** do **not** rely on mesh picking. Pick by 2D distance from the pointer to each present ring's arc in engine space (within `tube + touchSlop`). If several qualify, choose the nearest.
- **Rotating:** on pointer down, store the angle from the ring centre to the pointer. On each move, compute the new angle, take the **signed, unwrapped difference**, and call `engine.rotateBy(ring, delta)`. The ring must never jump when grabbed. Default is 1:1 free rotation; keep `ROTATION_MODE` switchable (?).
- **Locked ring:** if `rotateBy` returns `locked`, play a small shake and a soft sound; do not move the ring.
- Highlight (glow outline) the ring being dragged.

### 8.5 Departure effect
When a `departed` event arrives: slide the ring a short distance away along its gap direction (?), then replace it with a burst of low-poly shards in the ring's colour (a pooled set of instanced meshes, simple tweens, no physics engine), then count the score up. Total time under about one second.

---

## 9. Game flow and UI

### 9.1 Screens
Main menu (play, level select, settings), in-level HUD (level number, score, restart, settings, power-up buttons), level-complete overlay (next, replay), settings (sound, music, vibration, theme).

### 9.2 Layout
Design **portrait first** (the reference game is a portrait mobile game) but browser portals are mostly landscape desktop. Centre a portrait play area with a decorative backdrop on wide screens, and make it responsive. HUD and menus are HTML/CSS over the canvas.

### 9.3 Visual identity (original)
Decide in Milestone 7 with the developer. Do not reuse the reference game's beige paper background, its ring colour set, its layout or its icons. Suggested direction to propose: a dark, calm backdrop (deep teal or ink) so polished metallic rings read clearly, with a small, distinctive accent palette. Provide two or three options as quick mockups and let the developer choose. A dark and a light theme are nice to have.

### 9.4 Power-ups (original)
Three simple helpers with our own names and art: a hint (highlight the next useful ring), a smash (remove one chosen ring), a burst (clear one random ring). Counts and unlocking are open decisions. Never make progress impossible without watching an ad.

### 9.5 Saving
`SaveManager` stores progress in `localStorage` inside try/catch (it can be unavailable). The game must run correctly with no storage.

---

## 10. Level system

### 10.1 Level file format (our own)
```json
{
  "schema": 1,
  "id": "o-001",
  "title": "First Steps",
  "rings": [
    { "id": "a", "cx": -140, "cy": 0, "r": 110, "tube": 14, "gapHalf": 0.87, "gapAngle": 3.1416, "color": "c1" },
    { "id": "b", "cx":  140, "cy": 0, "r": 110, "tube": 14, "gapHalf": 0.87, "gapAngle": 0.0,    "color": "c2" }
  ],
  "pins": [
    { "id": "p1", "owner": "a", "held": "b", "attach": 0.0, "len": 22, "halfWidth": 0.12 }
  ],
  "meta": { "difficulty": 1, "solution": [ { "ring": "b", "gapAngle": 3.1416 } ] }
}
```
A closed ring has `"gapHalf": null`. `meta.solution` is written by the solver, not by hand.

### 10.2 Pacing for our original levels (our own curve)
Introduce one idea at a time:
1. One pin, two rings (learn the drag and the gap).
2. A chain of three rings (order matters).
3. A ring that owns two pins (it is locked until one is cleared).
4. Introduce a closed ring.
5. Branching: two independent sub-problems.
6 to 10. Combinations and small traps.
Then new elements one at a time (Milestone 6). Target **30 polished levels first, then up to 50**. Validate that difficulty rises naturally before building more.

### 10.3 Solver (`engine/solver.ts`, also a CLI in `tools/`)
Because rotation is free, only a few angles matter for each ring: angles where its gap covers a chosen subset of the pins on it. Per ring, generate **candidate gap angles** (the gap centred on each pin, and on the midpoint of pin groups that fit inside one gap).
- **State:** (set of present rings, candidate-angle index per ring, detached pins).
- **Move:** set one ring to one of its candidate angles, allowed only if `canRotate` holds in the current state; then run `resolveDepartures`.
- **Search:** breadth-first search with memoisation, capped by a state budget. Output the shortest solution as a list of `{ring, gapAngle}` moves, or report "no solution found within budget".
- Fall back to a greedy dependency-order heuristic for bigger boards. Report solution length and branching as difficulty metrics.

### 10.4 Generator (Milestone 5)
Build levels **in reverse** so solvability is guaranteed: start from the last ring to leave and add rings and pins that must leave before it, following templates. Then run lint and the solver, and score difficulty. Hand-tune the first levels; use templates for the middle; use constrained generation for later ones.

**As built (2026-12-01, tools/levelgen.ts):** forward random generation on templates (cluster, chain, block, flower, symmetric, nest, and two fixed picture boards: Sunflower for level 10, Snowflake for level 30), then lint, solve and rate; per-level **goals** filter candidates (planning moves, chain-reaction size, difficulty window, required bar pieces, every bar needed). **Bar pieces** for the bar chapter (21-30), patterns from reference levels 21-30 built on our own boards: *edge* bars that hook the rings lined up along them, *L-bars* whose arm turns in, and *cages* (a U around a hooked ring), plus the straight stop rods between two rings. Each level is written as soon as it is picked; a level gives up searching after 8 minutes and uses the boards found so far.

### 10.5 Dev editor (`editor.html`, dev only)
Drag rings and pins, rotate gaps, add a pin by dragging from an owner to a held ring, show the diagram overlay for reference tracing (private), run lint and the solver, export JSON. Excluded from production builds. This is the main tool for authoring both our original levels and the private reference fixtures.

---

## 11. Testing and performance

### 11.1 Tests (Vitest)
- `angles.ts`: wrap and distance edge cases (around 0 and 2pi, negatives).
- `Engine`: lock rule, departure cascade, no-op moves, determinism, replay equality.
- Golden replays G1 and G3 now; G2, G4, G5 when data arrives.
- Property tests (optional fast-check): random move sequences never throw, `present` only shrinks, angles stay finite, replaying a recorded move list gives the same final state.
- Solver tests on hand-built solvable and unsolvable boards.
- Lint rule tests.
- Architecture test: `src/engine/**` has no forbidden imports.
- Build guard test (Section 7.5).

### 11.2 Performance targets
Targets on the HP EliteBook 840 G3 (Intel HD 520): steady **60 fps** at 1280x720 (minimum 30 fps in the heaviest level), under 100 draw calls, no frame hitches during departure effects, quick first load. Measure with the Babylon inspector and the browser performance panel, and record numbers in each milestone report. Techniques: share geometry and materials, freeze static meshes, pool shard meshes, avoid per-frame allocations, cap resolution.

### 11.3 Manual checklist per milestone
Chrome and Firefox desktop, mouse and touch (browser device emulation), small and large window, rapid dragging, dragging two rings in a row, tab switch and return.

---

## 12. Milestones

Each milestone ends with: tests green, app runs, a short report (what changed, numbers, deviations, questions), then **stop for review**.

### M0. Setup and conventions
Scaffold Vite + TypeScript (strict) + Vitest; create the folder structure; `.gitignore` (including `reference/` and `fixtures/reference/`); scripts: `dev`, `build`, `preview`, `test`, `lint:levels`, `check:no-reference`; README with run steps; copy Section 6 to `docs/mechanics-spec.md`.
**Done when:** `npm run dev` shows a blank page, `npm test` runs a sample test, `npm run build` produces `dist/`.

### M1. Visual prototype (the developer's first milestone)
One metallic open ring in a Babylon scene with an orthographic camera and basic lighting. Drag to rotate it about its centre with mouse and touch; no jump on grab; smooth.
**Done when:** it runs at 60 fps on the target laptop, works on touch emulation, and the code is commented for a beginner to Babylon.js.

### M2. Engine core (pure TypeScript)
Implement Section 6: types, angles, config, `Engine`, events, lint, win. Write the golden replays G1 and G3 with **our own simple test boards** (generic, not the private fixtures), plus the unit and property tests. Add the architecture test. Then run the **2D/Babylon decision gate** (Section 4.1) and report.
**Done when:** all tests pass and the gate numbers are reported.

### M3. One playable level, original
Renderer reads engine state. Draw several rings and pins; drag rings; locked feedback; automatic departure with slide and shatter; score count-up; level-complete overlay; restart. Use a small original 3-ring board.
**Done when:** the board can be played start to finish in the browser at target fps.

### M4. Reference conformance (Level1 to Level5, private)
Fixture loader; dev editor with image overlay; fixtures for Level1 to Level5 (A boards); replay tests; solver runs for levels without verified steps; the developer runs experiments E1 to E8 on the real game; update Section 6 and `docs/mechanics-spec.md`; write `docs/conformance-report.md`; build guard in place.
**Done when:** every mechanic in the report is matches, deviates (with fix) or unknown (with a plan), and the engine solves all five fixtures.

### M5. Level system, solver, generator, original levels
Finalise schema, loader and registry; solver CLI; lint CLI; generator templates; author **30 original levels** following the pacing curve (Section 10.2); progression and save.
**Done when:** every shipped level passes lint and the solver, and the game flows level to level.

### M6. Extra mechanics (one at a time)
For each of closed-ring polish, stop pins, latches with slide bars, bombs: (1) the developer documents behaviour by experiment, (2) the agent updates the spec, (3) the engine and tests are extended behind a flag, (4) renderer and editor support, (5) new original levels that use it. Do not guess behaviour.

### M7. UI and polish
Menus, HUD, level select, settings, theme, original visual identity (Section 9.3), power-ups (Section 9.4), responsive layout, transitions, feedback.

### M8. Audio and performance pass
Howler-based SFX (original or clearly licensed), optional music, vibration on mobile. Profile on the target laptop, trim assets, analyse the bundle, lazy-load where useful.

**Built (2026-11-29):**
- Audio is synthesized with the Web Audio API instead of Howler (src/audio/Sound.ts): no audio files, nothing to license, ~0 KB. Effects per theme finish (plastic pops, wooden knocks, icy tinkles; cascades climb in pitch), UI clicks, hint chime, chapter fanfare, completion jingle, breeze gusts, and (2026-12-06) one music track supplied by the developer (Music/, shipped as a 96 kbps copy in src/audio/music.mp3, ~0.8 MB; its license is the developer's to confirm), replacing the generated loops. The music follows the flow of play: muffled behind the menu and the level-complete screen, opening up (a low-pass filter rising) as the board empties, ducked under the hint chime, chapter fanfare and completion jingle, and toned per chapter (plain, warm wood, airy frost). The Sound and Music switches apply live; audio pauses when the tab is hidden or an ad plays.
- Tutorials (2026-12-06): level 1 walks the player through the first turn (a hand swipes on the ring to turn, the hint marker shows where its gap must go, then a second line once the ring is held). Hints start at level 5 (the bulb is hidden on levels 1-4); the first time a player reaches a level with hints, a bubble points at the bulb until they use a hint, tap the bubble or solve the level (saved, shown once).
- Performance on the target laptop (HD 520): the scene draws only when something changes or moves (idle costs nothing); the breeze sways the frame with compositor transforms instead of repainting; shard edges use an inverted hull instead of the outline renderer; shard shaders are compiled at level start; the audio context (0.4 s to create here) is created in idle time, not on the first tap. Forced continuous redraw holds ~60 fps at 1280x720 on every level.
- Bundle: 293 KB gzipped main file, no other downloads; Babylon's unused texture loaders stay as lazy chunks that are never fetched.

### M9. Platforms and publishing
`PlatformAdapter` interface and `LocalAdapter` (the interface is created early in M3 so game code never calls a portal SDK directly):
```ts
interface PlatformAdapter {
  initialize(): Promise<void>;
  gameplayStart(): void;
  gameplayStop(): void;
  showMidgameAd(): Promise<void>;
  showRewardedAd(): Promise<boolean>;
}
```
1. itch.io test build: set Vite `base: './'`, zip so `index.html` is at the zip root, upload, collect feedback.
2. CrazyGames: follow the current official docs (Basic vs Full launch). Implement `CrazyGamesAdapter`.
3. Poki: read the current revenue-deal and exclusivity terms **before** submitting. The handoff notes that the documented default web-exclusive deal can involve a long (five-year) web exclusivity; verify the current terms and do not assume other portals stay open to you.
Always pause audio and input during ads, resume correctly, grant rewards only when the platform confirms, and never require ads for core progression.

### M10. Mobile (only if the browser version shows traction)
Evaluate a wrapper such as Capacitor for Android and iOS; touch tuning; mobile ad integration; store submission. Not planned in detail yet.

---

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Rotation rule (R4) is wrong | Confirmed by experiments E1, F1, F2, G1; slack size is one constant (`PIN_SLACK`) |
| Babylon too heavy for weak GPUs or too large a bundle | Tree-shaking, tiny environment, decision gate at M2, swappable renderer |
| Solver too slow on big boards | State cap, greedy fallback, generate by reverse construction |
| Copying the reference by accident | Section 2, build guard, original levels only, original art and UI |
| Portal rejection or exclusivity surprises | Verify current docs and agreements before signing; adapter keeps code portable |
| Scope creep | Milestone gates; later mechanics wait for M6; no backend |
| Touch input feels bad | Test early on real phones (browser portals and mobile browsers) |

---

## 14. Open decisions (do not assume)

Final game name; colour palette and visual identity; flat vs 3D-metallic look (default: 3D-metallic rings, orthographic camera); free vs snapped rotation; exact departure animation; power-up set and counts; level select screen; daily challenges; first portal; whether to accept an exclusive Poki deal; whether mobile is worth it after launch.

---

## Appendix A. Reference input convention

The developer provides reference information labelled **`Level1`, `Level2`, `Level3`, `Level4`, `Level5`** (exactly these names, no spaces). Place it as:
```
reference/                  # gitignored, never shipped
  Level1/
    board.webp              # diagram(s) from the developer
    data.json / page.html   # scraped text data (ring table, pin relationships, candidate steps)
    notes.md                # developer's own notes (optional)
    recording.mp4           # screen recording (optional)
  Level2/ ... Level5/
  experiments.md            # results of E1..E8
```
When the developer says "Level3", read `reference/Level3/` and the matching `fixtures/reference/level3.json`. If a level has several boards (A to H small boards, I and J large boards), use the **A board** only. At the start of each task, list the files you found and ask for anything missing.

## Appendix B. First message to paste into the agent

> Read `gameplan.md` in full. Do Milestone M0 only: scaffold the project exactly as described, create the folder structure and `.gitignore`, add the npm scripts, write the README, and copy Section 6 into `docs/mechanics-spec.md`. Explain each file you create in a short comment at its top. Run the build and the sample test, then report what you did and stop. Do not start M1. Do not fetch anything from the reference game's website. Ask me if anything in the plan is unclear.

## Appendix C. Glossary

- **Ring:** a circular tube. Open rings have a gap; closed rings do not.
- **Gap:** the opening in an open ring; its centre angle is the ring's rotation state.
- **Pin (hook, shackle):** a stub fixed to an owner ring whose end straddles another ring's tube.
- **Owner / held ring:** the ring that carries a pin / the ring whose tube the pin straddles.
- **Clear pin:** a pin that sits inside the held ring's gap, so it no longer blocks that ring.
- **Departure:** a ring leaving the board once all pins touching it are clear.
- **Detached pin:** a pin whose owner has turned away, so it no longer clasps anything.
- **Golden replay:** a recorded move list with the expected departures, used as a regression test.
- **Fixture:** a private test level used only to check mechanics, never shipped.
