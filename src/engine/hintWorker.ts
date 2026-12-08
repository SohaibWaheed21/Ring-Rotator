// Hint fallback, off the main thread: when the player has left the level's stored plan, search for
// a first move from their board. A fresh search takes seconds (minutes on the biggest levels), so it
// must not block the game; Game stops this worker when its time is up.
import { solve } from './solver.ts';
import type { LevelDef, State } from './types.ts';

onmessage = (e: MessageEvent<{ level: LevelDef; state: State }>) => {
  // slack 0: the fast search; its moves also work with pin sliding (see solve)
  postMessage(solve(e.data.level, Infinity, { slack: 0 }, e.data.state).solution?.[0] ?? null);
};
