// Hint: the next useful move from where the player is now (gameplan 9.4). Uses the level's stored
// solution rather than a fresh search (a search on big boards takes seconds): it replays the plan
// from the current board on the engine itself (then restores it). Moves the board already did are
// no-ops in a replay (a ring gone, or already turned there), so a player who followed the plan gets
// its next step. If the full plan no longer clears the board, later parts of it are tried, in case
// the player solved the start another way. null when nothing in the plan works from here.
import type { Engine } from './Engine.ts';
import type { Move } from './types.ts';
import { angDist } from './angles.ts';
import { playAll } from './replay.ts';

const DONE_ANGLE = 0.03; // radians: a ring this close to a move's target has already made that move
const DONE_OFFSET = 1;   // world units, the same for a bar

/** Whether `m` would still change something on the board. */
function pending(engine: Engine, m: Move) {
  const s = engine.state;
  return 'bar' in m
    ? s.present.has(m.bar) && Math.abs(s.offset[m.bar] - m.offset) > DONE_OFFSET
    : s.present.has(m.ring) && angDist(s.gapAngle[m.ring], m.gapAngle) > DONE_ANGLE;
}

export function nextHint(engine: Engine, solution: readonly Move[]): Move | null {
  const snap = engine.snapshot();
  try {
    for (let k = 0; k < solution.length; k++) {
      const next = solution.slice(k).find((m) => pending(engine, m));
      if (!next) return null; // nothing left to do (the board is clearing itself)
      const clears = playAll(engine, solution.slice(k));
      engine.restore(snap);
      if (clears) return next;
    }
    return null;
  } finally {
    engine.restore(snap);
  }
}
