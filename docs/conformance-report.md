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
| M3 | R4 rotation lock (`ownedPinsClear`) | **consistent** (needs E1) | No guide step ever turns a ring while a pin it owns is engaged: Level 4 turns ring 1 only after ring 3's gap covers ring 1's pin, and turns ring 7 only after ring 3 has left; Level 5 turns ring 5 only after ring 3 has left. A guide written for a looser rule would not need that order. Direct check = E1 + probe P1 |
| M4 | Closed ring as an owner | **matches** | Level 4 ring 4 (closed) owns four pins and leaves in the cascade [4,7] once all four are clear |
| M5 | Board geometry: rings never overlap; joined only by pin stubs | **deviated, fixed** | Every reference board keeps rings apart. Our M2 lint warned about touching rings and allowed crossing ones, and our M3 level used crossing rings. Fixed: lint now warns when tubes overlap (as gameplan 6.6 says), test boards and `level-001` were redrawn with separate rings |
| M6 | Pin look: stub from the owner, crossbar straddling the held tube, plate inside the held tube | **deviated, cosmetic** | Our pin is a stub plus a torus collar. Fine for now; revisit in M7 (original art either way) |
| M7 | Gap width | **close** | Measured half-width (tube centre-line) about 52 deg on levels 2 to 5, 37 deg on level 1; our default `GAP_HALF` is 50 deg |
| U1 | Free vs snapped rotation | unknown | E2 |
| U2 | Pins re-engage when a gap turns away again | unknown | E3. Our model: yes (clearness is recomputed every move) |
| U3 | Exact clear tolerance (how precisely a gap must face a pin) | unknown | Probe P2. With the measured gap, our solver finds shortcuts on Level 4 (6 moves vs 8) and Level 5 (5 vs 6) by covering two pins with one gap. If the real game refuses them, the clear window should be measured from the visible opening (between the rounded tips) instead of the tube centre-line; see proposal below |
| U4 | R5 detach (owner turning away swings its pins off) | unknown | Not exercised by any guide step. E1/E3 |
| U5 | Departure motion and timing | unknown | E4 (ours: slide out through the gap 0.25 s, then shatter about 0.6 s) |
| U6 | Score formula | unknown | E5 (ours: k-th ring of a move scores k x 100) |
| U7 | Tap feedback, power-ups, undo/restart | unknown | E6, E7, E8 |

## Guide wording vs traced pins

The guide states directions as eight compass points with "slightly". Each stated direction lies
15 to 45 deg from the pin that move clears (test: `every stated direction points at a pin on
that ring`, tolerance 50 deg). Replays therefore aim each move at the pin nearest the stated
direction, as a player lines the gap up with the pin they can see. One step taken literally
would miss: Level 2 step 1 says "lower left" (225 deg) for a pin at 180 deg, just outside our
clear window.

## Proposed changes to Section 6 (not applied; waiting for the developer)

1. **U3, clear tolerance.** If probe P2 fails on the real game: redefine `gapHalf` as the
   half-width of the *visible* opening (between the rounded tube ends). The renderer then draws
   the centre-line arc to `gapHalf + tube / r`, and the tracer measures the visible opening
   (about 45 deg instead of 52). R2 stays as written.
2. **GAP_HALF default.** If P2 passes, move the default from 0.87 to 0.91 rad (52 deg) to match
   the measured boards.
3. **6.7 golden replays.** G1 to G5 now run against the private fixtures (done; see
   `tests/reference.test.ts`). G1 and G3 also run on our own generic boards.

## Plan for each unknown

All unknowns are experiments for the developer on the real game; the sheet with exact moves is
`reference/experiments.md`. Each result updates Section 6, `docs/mechanics-spec.md` and this
report. Engine changes for U1 to U4 are one config value or policy each (`src/engine/config.ts`).
