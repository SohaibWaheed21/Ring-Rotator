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

## Results per mechanic

| # | Mechanic | Status | Evidence |
|---|---|---|---|
| M1 | Topology: a pin is owned by one ring and straddles another | **matches** | Guide text and diagrams, all 5 levels (20 pins) |
| M2 | R6 departure: a ring leaves when every active pin touching it is clear; cascades resolve in one move | **matches** | All 20 walkthrough steps give exactly the guide's departures, including cascades [1,2], [4,7], [6,5], [2,1] and five "no departure yet" steps in Level 4. Test: `walkthrough gives the expected departures at every step` |
| M3 | R4 rotation lock | **deviates, fix pending F1** | E1: a ring with one engaged shackle turns; two or more lock it until a held ring is gone. That is policy `atMostOneOwnedPinEngaged`, not our default `ownedPinsClear`. The guide's move order never needed the difference, which is why the replays still pass. Switch waits on F1 (what the single shackle does while its owner turns) |
| M4 | Closed ring as an owner | **matches** | Level 4 ring 4 (closed) owns four pins and leaves in the cascade [4,7] once all four are clear |
| M5 | Board geometry: rings never overlap; joined only by pin stubs | **deviated, fixed** | Every reference board keeps rings apart. Our M2 lint warned about touching rings and allowed crossing ones, and our M3 level used crossing rings. Fixed: lint now warns when tubes overlap (as gameplan 6.6 says), test boards and `level-001` were redrawn with separate rings |
| M6 | Pin look: stub from the owner, crossbar straddling the held tube, plate inside the held tube | **deviated, cosmetic** | Our pin is a stub plus a torus collar. Fine for now; revisit in M7 (original art either way) |
| M7 | Gap width and clear tolerance | **matches** | Measured half-width (tube centre-line) about 52 deg on levels 2 to 5. P2: one gap does cover two pins 90 deg apart, as our model predicts. `GAP_HALF` default moved to 0.91 rad (52 deg) |
| M8 | Order matters (Level 3 alternative order) | **matches** | P3: turning ring 1 onto ring 2's pin first frees only ring 2 |
| U1 | Free vs snapped rotation | **matches** | E2: follows the finger around the centre, both directions, stays where released. Same as our input |
| U2 | Pins re-engage when a gap turns away again | unknown | E3. Our model: yes (clearness is recomputed every move) |
| U3 | Exact clear tolerance | **matches** | P2: the solver's shortcut (one gap covering two pins) works in the real game. Keep `gapHalf` measured at the tube centre-line |
| U4 | R5: what a single engaged shackle does while its owner turns | unknown, **blocks the R4 switch** | Follow-up F1/F2. Our current R5 would detach it after 0.15 rad, which under the new R4 would clear Level 1 just by nudging ring 1; that seems unlikely |
| U5 | Departure motion and timing | partly known | E4: the freed ring shatters and disappears. Whether it moves first is follow-up E4 detail (ours: slides out through the gap 0.25 s, then shatters). Our animation is our own style either way |
| U6 | Score formula | unknown | E5: probably based on time and number of moves. Ours is our own design anyway (k-th ring of a move scores k x 100); revisit in M7 |
| U7 | Tap feedback, power-ups, undo/restart | partly known | E7: Hint names the next ring to move; Firework destroys a random shackle or ring; Hammer not reported yet. E8: a pause button leads to restart or main menu; no undo. E6 open. We build original versions in M7 |

## Guide wording vs traced pins

The guide states directions as eight compass points with "slightly". Each stated direction lies
15 to 45 deg from the pin that move clears (test: `every stated direction points at a pin on
that ring`, tolerance 50 deg). Replays therefore aim each move at the pin nearest the stated
direction, as a player lines the gap up with the pin they can see. One step taken literally
would miss: Level 2 step 1 says "lower left" (225 deg) for a pin at 180 deg, just outside our
clear window.

## Changes to Section 6 from the experiments (2026-11-26)

1. **Applied:** `GAP_HALF` default 0.91 rad (P2 passed); `ROTATION_MODE` free confirmed (E2);
   E1 result recorded under R4.
2. **Pending F1:** switch `ROTATION_POLICY` to `atMostOneOwnedPinEngaged` and rewrite R5 to
   match what a single shackle does while its owner turns.
3. **6.7 golden replays.** G1 to G5 now run against the private fixtures (done; see
   `tests/reference.test.ts`). G1 and G3 also run on our own generic boards.

## Plan for each unknown

All unknowns are experiments for the developer on the real game; the sheet with exact moves is
`reference/experiments.md`. Each result updates Section 6, `docs/mechanics-spec.md` and this
report. Engine changes for U1 to U4 are one config value or policy each (`src/engine/config.ts`).
