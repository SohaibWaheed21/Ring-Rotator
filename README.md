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

## Private material

`reference/` and `fixtures/reference/` hold reference-game data used only to test mechanics.
They are gitignored, and `npm run build` fails if any of it reaches `dist/`.
