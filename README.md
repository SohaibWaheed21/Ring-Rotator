# RingLoop

A browser ring-puzzle game (TypeScript + Vite + Babylon.js). Full plan: [gameplan.md](gameplan.md).

## Run (PowerShell)

```powershell
npm install        # once
npm run dev        # dev server, open the printed URL
npm test           # unit tests (Vitest)
npm run build      # type-check + production build to dist/ + reference guard
npm run preview    # serve dist/ locally
```

## Dev tools

```powershell
npm run lint:levels               # lint + solve every shipped level (exit 1 on errors)
npm run solve -- src/levels/level-012.json   # shortest solution of one level
npm run gen:levels                # rebuild the 30 shipped levels (seeded, takes about a minute)
```

- Open any level directly: `http://localhost:5173/?level=12`.

- **Level editor:** run `npm run dev`, open `/editor.html`. Load a level or fixture, overlay a
  diagram, move rings and pins, lint, solve, play-test, export JSON. Never part of the build.
- **Reference tracer:** `python tools/trace_reference.py 1 2 3 4 5` turns `reference/LevelN/`
  into `fixtures/reference/levelN.json` (needs Python with Pillow, numpy, scipy).

## Private material

`reference/` and `fixtures/reference/` hold reference-game data used only to test mechanics.
They are gitignored, and `npm run build` fails if any of it reaches `dist/`.
