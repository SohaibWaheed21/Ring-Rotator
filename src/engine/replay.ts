// Replay: play a solution move the way a finger would, in small drag steps, so departures and
// collisions happen mid-move exactly as in the game. Used by tests, the level generator and tools.
import type { Engine } from './Engine.ts';
import { angDelta } from './angles.ts';
import type { Move } from './types.ts';

/** Play one move in small steps. Returns false if the piece jammed before reaching its target. */
export function playMove(engine: Engine, move: Move) {
  const isBar = 'bar' in move;
  const id = isBar ? move.bar : move.ring;
  let left = isBar ? move.offset - engine.state.offset[id] : move.turn ?? angDelta(engine.state.gapAngle[id], move.gapAngle);
  const step = isBar ? 1 : 0.01;
  while (Math.abs(left) > 1e-9 && engine.state.present.has(id)) {
    const d = Math.sign(left) * Math.min(step, Math.abs(left));
    left -= d;
    if (!(isBar ? engine.slideBy(id, d) : engine.rotateBy(id, d)).ok) return false;
  }
  return true;
}

/** Play every move; true if the board is cleared at the end. */
export function playAll(engine: Engine, moves: readonly Move[]) {
  for (const m of moves) if (!playMove(engine, m)) return false;
  return engine.isComplete();
}
