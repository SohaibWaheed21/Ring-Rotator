# Conformance report: our rules vs the reference game (Level1 to Level5, A boards)

Written in M4 (2026-11-26). Evidence comes from the private fixtures in `fixtures/reference/`
(traced by `tools/trace_reference.py` from the developer's files in `reference/`) and the
replay tests in `tests/reference.test.ts`. The guide's walkthroughs are marked "candidate,
gameplay confirmation pending" by the guide itself, so **matches** below means "matches the
guide"; the real game on the developer's phone is the final arbiter (experiments in
`reference/experiments.md`).

## How the fixtures were made

- Ring centres, radii, tube thickness and gap direction/width: fitted to the coloured pixels of
  each board diagram (least-squares circle, largest empty arc = gap).
- Topology (which ring owns which pin on which ring): taken from the guide text
  ("Ring A is connected to a blocking relationship with ring B" = A owns, B is held). The
  diagrams agree: every stub is drawn in its owner's colour.
- Pin attach angle: direction of the owner-coloured stub; stub length: where that ray meets the
  held ring's centre-line.
- Checked visually in the dev editor with the diagram overlaid (rings and pins line up).

| Level | Rings | Pins | Closed rings | Guide steps | Solver (shortest) |
|---|---|---|---|---|---|
| 1 | 2 | 1 | 0 | 1 | 1 move |
| 2 | 3 | 2 | 0 | 2 | 2 moves |
| 3 | 4 | 3 | 0 | 3 | 3 moves |
| 4 | 7 | 8 | 1 (ring 4) | 8 | 6 moves (see U3) |
| 5 | 7 | 6 | 0 | 6 | 5 moves (see U3) |
| 7 | 9 | 7 | 2 | 7 | (stop pin not modelled) |
| 8 | 9 | 8 | 1 | 8 | (stop pins not modelled) |
| 9 | 12 | 9 | 3 | 9 | (stop pins not modelled) |

Levels 6 to 10 were added in M5 with the developer's written permission. Levels 7, 8 and 9 contain
rings, pins and stop pins; they are traced as fixtures with the stop pins left out (stop pins only
limit how far a ring turns, M6). Levels 6 and 10 use slide bars and clamps (M6) and are not traced.
All 44 walkthrough steps across the eight fixtures give exactly the guide's departures.

## Results per mechanic

| # | Mechanic | Status | Evidence |
|---|---|---|---|
| M1 | Topology: a pin is owned by one ring and straddles another | **matches** | Guide text and diagrams, all 5 levels (20 pins) |
| M2 | R6 departure: a ring leaves when every active pin touching it is clear; cascades resolve in one move | **matches** | All 44 walkthrough steps (levels 1-5, 7-9) give exactly the guide's departures, including many cascades, several "no departure yet" steps, and boards of up to 12 rings with 3 closed rings. Test: `walkthrough gives the expected departures` |
| M3 | R4 turning an owner: pins slide a little, then jam | **matches** | F1/F2: an owner with an engaged shackle cannot really turn. G1 (round 3): it nudges a few degrees (also a closed ring with four pins), and a nudge slides a pin into a nearby gap and frees the rings. Engine: pin tips follow the owner and may drift `PIN_SLACK` off the held tube. All eight reference walkthroughs still replay exactly. Explains the guide's "turn closed ring 12 together with its attached pins" (Levels 14, 15) |
| M4 | Closed ring as an owner | **matches** | Level 4 ring 4 (closed) owns four pins and leaves in the cascade [4,7] once all four are clear |
| M5 | Board geometry: rings never overlap; joined only by pin stubs | **deviated, fixed** | Every reference board keeps rings apart. Our M2 lint warned about touching rings and allowed crossing ones, and our M3 level used crossing rings. Fixed: lint now warns when tubes overlap (as gameplan 6.6 says), test boards and `level-001` were redrawn with separate rings |
| M6 | Pin look: stub from the owner, crossbar straddling the held tube, plate inside the held tube | **deviated, cosmetic** | Our pin is a stub plus a torus collar. Fine for now; revisit in M7 (original art either way) |
| M7 | Gap width and clear tolerance | **matches** | Measured half-width (tube centre-line) about 52 deg on levels 2 to 5. P2: one gap does cover two pins 90 deg apart, as our model predicts. `GAP_HALF` default moved to 0.91 rad (52 deg) |
| M8 | Order matters (Level 3 alternative order) | **matches** | P3: turning ring 1 onto ring 2's pin first frees only ring 2 |
| U1 | Free vs snapped rotation | **matches** | E2: follows the finger around the centre, both directions, stays where released. Same as our input |
| U2 | Pins re-engage when a gap turns away again | unknown | E3. Our model: yes (clearness is recomputed every move) |
| U3 | Exact clear tolerance | **matches** | P2: the solver's shortcut (one gap covering two pins) works in the real game. Keep `gapHalf` measured at the tube centre-line |
| U4 | R5 detach (a clear pin leaves through the gap when its owner turns) | **consistent** | Follows from the same geometry as R4 (G1); now modelled directly: the pin detaches when its tip leaves the held tube |
| U5 | Departure motion and timing | known | E4: the freed ring shatters, and the pieces fall off the screen (sometimes it just disappears). Ours slides out through the gap for 0.25 s, then shatters into falling shards. Our own style; can drop the slide in M7 if it feels slow |
| U6 | Score formula | unknown | E5: probably based on time and number of moves. Ours is our own design anyway (k-th ring of a move scores k x 100); revisit in M7 |
| U7 | Tap feedback, power-ups, undo/restart | known | E7: Hint names the next ring to move; Firework destroys a random shackle or ring; Hammer breaks a shackle of your choice. E8: a pause button leads to restart or main menu; no undo. E6: developer leaves tap feedback to us. We build original versions in M7 |

## Guide wording vs traced pins

The guide states directions as eight compass points with "slightly". Each stated direction lies
15 to 45 deg from the pin that move clears (test: `every stated direction points at a pin on
that ring`, tolerance 50 deg). Replays therefore aim each move at the pin nearest the stated
direction, as a player lines the gap up with the pin they can see. One step taken literally
would miss: Level 2 step 1 says "lower left" (225 deg) for a pin at 180 deg, just outside our
clear window.

## Changes to Section 6 from the experiments (2026-11-26)

1. **Applied:** `GAP_HALF` default 0.91 rad (P2 passed); `ROTATION_MODE` free confirmed (E2);
   R4 `ownedPinsClear` confirmed (F1, F2) with the physical reason noted under R4.
2. **Applied (G1, round 3):** R4/R5 rewritten as pin sliding with slack; the old `ROTATION_POLICY` and `DETACH_ANGLE` are gone.
3. **E3 (2026-12-03):** the developer first said a freed pin shatters at once, then corrected it: shackles
   break only after their ring has shattered. The model keeps pins until the ring leaves (a freed pin
   grips again if the gap turns away); the game shows them breaking right after the ring shatters.
4. **6.7 golden replays.** G1 to G5 now run against the private fixtures (done; see
   `tests/reference.test.ts`). G1 and G3 also run on our own generic boards.
5. **Applied (G2, G3, G4):** slide bars and stop rods (6.3b) built: engine, solver, lint,
   rendering, dragging. Reference levels 6 and 10 (bars) are still not traced, so bars are checked by
   our own boards (`tests/bars.test.ts`), not by replays of the reference.

6. **Confirmed (round H, from reference levels 21-30):** clamps never block anything, also after
   their bar has left (H1); grey stop rods behave exactly like coloured bars (H2); a ring hooked
   on a bar leaves as soon as the bar slides out from under its stub (H3). No engine change needed.

## Plan for each unknown

All unknowns are experiments for the developer on the real game; the sheet with exact moves is
`reference/experiments.md`. Each result updates Section 6, `docs/mechanics-spec.md` and this
report. Engine changes for U1 to U4 are one config value or policy each (`src/engine/config.ts`).
