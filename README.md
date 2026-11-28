# Ring Rotator

A browser puzzle game about interlocked rings. Each ring has a gap, and rings are pinned to
each other. Turn a ring so its gap lines up with the pins holding it, and it slides free.
Clear every ring to finish the level. Later levels add stop rods: bars that block rings from
turning until you slide them out of the way.

Built with TypeScript, Vite and Babylon.js (3D metallic rings, orthographic camera). Code
name: RingLoop. Full design and milestone plan: [gameplan.md](gameplan.md).

## Status

| Milestone | State |
|---|---|
| M0-M5: setup, visual prototype, rules engine, first level, rules checked against the reference game, level system | done |
| M6: extra mechanics (pin sliding, slide bars and stop rods) | done; bombs dropped for now |
| M7: UI and polish (menus, themes per ten levels, settings) | next, see [docs/ui-plan.md](docs/ui-plan.md) |
| M8-M9: audio, performance, publishing on web portals | later |

30 original levels (levels 9-30 have two board variants each), generated and checked by a
solver so every level is solvable.

## Play it locally

Needs Node.js 22 or newer.

```powershell
npm install        # once
npm run dev        # dev server; open the printed URL (http://localhost:5173)
```

- **Controls:** drag a ring around its centre to turn it; drag a rod along its length to slide it.
  Works with mouse and touch.
- **Level select:** the ☰ button, top left. In the dev server every level is unlocked; in a
  real build a level unlocks when you finish the one before.
- **Jump to a level:** `http://localhost:5173/?level=12`.
- Progress and best scores are saved in the browser (localStorage).

## Commands

```powershell
npm test               # unit tests (Vitest)
npm run build          # type-check, production build to dist/, then the reference guard
npm run preview        # serve dist/ locally
npm run lint:levels    # lint and solve every shipped level (exit 1 on errors)
npm run solve -- src/levels/level-012.json   # shortest solution of one level
npm run gen:levels     # rebuild all shipped levels (seeded; slow, can take hours)
node tools/levelgen.ts 12 14                 # rebuild only levels 12 and 14
```

## Dev tools

- **Level editor:** run `npm run dev` and open `/editor.html`. Load a level, overlay a
  diagram, move rings and pins, lint, solve, play-test and export JSON. Never part of the build.
- **Reference tracer:** `python tools/trace_reference.py 1 2 3 4 5` turns private reference
  screenshots into test fixtures (needs Python with Pillow, numpy and scipy).

## Project layout

```
src/
  engine/    rules, solver, level lint, move replay (pure TypeScript, no DOM, no Babylon)
  render/    Babylon scene, ring, pin and bar meshes, effects, palette
  input/     pointer drags to ring turns and bar slides
  game/      glue between engine, renderer, HUD, score and save
  ui/        HTML HUD, level select and overlays
  levels/    shipped level JSON files and the registry
  storage/   save data in localStorage
  platform/  adapter for web game portals (local stub for now)
tools/       level generator, lint, solver CLI, level editor, reference tracer
tests/       Vitest suites (engine, bars, solver, lint, levels, progress, architecture)
docs/        mechanics spec, conformance report, UI plan
scripts/     build guard that keeps reference material out of dist/
```

## Private material

`reference/` and `fixtures/reference/` hold screenshots and notes from the reference game,
used only to check that the rules behave right. They are gitignored and never committed, the
tests that use them are skipped when they are missing, and `npm run build` fails if any of it
reaches `dist/`. Shipped levels, art and names are original.
