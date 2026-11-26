// Solver (gameplan 10.3): finds the shortest move list that clears a level, or reports that
// none exists within a state budget. Used by lint, tests, tools and the dev editor.
//
// Rotation is free, but only a few moves matter in any state:
//  - turn a ring so its gap is centred on one of its held pins, or between two that fit one gap;
//  - nudge an owner whose pins are engaged as far as it goes either way (its pins slide a little,
//    which can push one into a nearby gap). A nudge that changes no pin's clearness is dropped:
//    otherwise every few-degree wiggle would count as a new state.
// Breadth-first search over the resulting states gives the shortest solution.
import { Engine, type EngineOptions } from './Engine.ts';
import { angDelta, angDist, wrap } from './angles.ts';
import type { LevelDef, State } from './types.ts';

export interface Move { ring: string; gapAngle: number; } // turn `ring` until its gap is at `gapAngle`
export interface SolveResult {
  solution: Move[] | null; // null = none found within budget
  explored: number;        // states visited (a rough difficulty signal)
}

const NUDGE = 0.5; // larger than any slack allows; the engine stops the turn where the pins jam

/** Gap angles worth trying for a ring now: centred on each held pin, and between pin pairs that fit one gap. */
function aims(engine: Engine, ring: string): number[] {
  const def = engine.rings.get(ring)!;
  if (def.gapHalf === null) return []; // a closed ring never clears anything by turning
  const held = engine.pins.filter((p) => p.held === ring && engine.isActive(p));
  const at = held.map((p) => engine.contact(p));
  const out = at.map(wrap);
  for (let i = 0; i < held.length; i++) {
    for (let j = i + 1; j < held.length; j++) {
      const room = 2 * def.gapHalf - held[i].halfWidth - held[j].halfWidth;
      if (angDist(at[i], at[j]) <= room) out.push(wrap(at[i] + angDelta(at[i], at[j]) / 2));
    }
  }
  return out;
}

/** Which pins are clear right now (to tell whether a nudge achieved anything). */
const clearPins = (e: Engine) => e.pins.filter((p) => e.isActive(p) && e.isClear(p)).map((p) => p.id).join();

const keyOf = (s: State) =>
  [...s.present].sort().map((id) => `${id}:${s.gapAngle[id].toFixed(4)}`).join(',') + '|' + [...s.detached].sort().join(',');

/**
 * `opts.slack = 0` searches without pin sliding: much faster, and any solution it finds also works
 * with sliding (sliding only adds moves). Lint and the generator use that; replay tests confirm.
 */
export function solve(level: LevelDef, maxStates = 200_000, opts: EngineOptions = {}): SolveResult {
  const engine = new Engine(level, opts);
  const start = engine.snapshot();
  const seen = new Set([keyOf(start)]);
  let frontier: { state: State; path: Move[] }[] = [{ state: start, path: [] }];

  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { state, path } of frontier) {
      engine.restore(state);
      const cleared = clearPins(engine);
      const moves: [string, number][] = [];
      for (const ring of state.present) {
        const cur = state.gapAngle[ring];
        for (const a of aims(engine, ring)) if (angDist(cur, a) > 1e-6) moves.push([ring, angDelta(cur, a)]);
        if (!engine.canRotate(ring)) moves.push([ring, NUDGE], [ring, -NUDGE]);
      }
      for (const [ring, delta] of moves) {
        engine.restore(state);
        const res = engine.rotateBy(ring, delta);
        if (!res.ok) continue;
        if (Math.abs(delta) === NUDGE && !res.events.some((e) => e.type === 'departed') && clearPins(engine) === cleared) continue;
        const gapAngle = engine.state.present.has(ring) ? engine.state.gapAngle[ring] : wrap(state.gapAngle[ring] + delta);
        const path2 = [...path, { ring, gapAngle }];
        if (engine.isComplete()) return { solution: path2, explored: seen.size };
        const s = engine.snapshot();
        const k = keyOf(s);
        if (seen.has(k)) continue;
        seen.add(k);
        if (seen.size >= maxStates) return { solution: null, explored: seen.size };
        next.push({ state: s, path: path2 });
      }
    }
    frontier = next;
  }
  return { solution: null, explored: seen.size };
}
