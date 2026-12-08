// Solver (gameplan 10.3): finds the shortest move list that clears a level, or reports that
// none exists within a state budget. Used by lint, tests, tools, the dev editor and the off-plan hint (src/engine/hintWorker.ts).
//
// Rotation is free, but only a few moves matter in any state:
//  - turn a ring so its gap is centred on one of its held pins, or between two that fit one gap;
//  - nudge an owner whose pins are engaged as far as it goes either way (its pins slide a little,
//    which can push one into a nearby gap). A nudge that changes no pin's clearness is dropped:
//    otherwise every few-degree wiggle would count as a new state;
//  - slide a bar as far as it goes either way (until a ring tube stops it, or it comes free);
//  - if a turn the short way is cut short (R10: a free shackle in the way), the same aim the long way round.
// Breadth-first search over the resulting states gives the shortest solution.
import { Engine, type EngineOptions } from './Engine.ts';
import { TAU, angDelta, angDist, wrap } from './angles.ts';
import type { LevelDef, Move, State } from './types.ts';

export type { Move };
export interface SolveResult {
  solution: Move[] | null; // null = none found within budget
  explored: number;        // states visited (a rough difficulty signal)
}

const NUDGE = 0.5;   // larger than any slack allows; the engine stops the turn where the pins jam
const SLIDE = 2000;  // longer than any bar's travel; the engine stops it at a ring or when it comes free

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

/** The signed angle a turn of `delta` travelled from `from` to `to` (the whole `delta` if the ring left). */
function turned(from: number, to: number, delta: number, stayed: boolean) {
  if (!stayed) return delta;
  const d = angDelta(from, to);
  return Math.sign(d) === Math.sign(delta) ? d : d + Math.sign(delta) * TAU;
}

/** Which pins are clear right now (to tell whether a nudge achieved anything). */
const clearPins = (e: Engine) => e.pins.filter((p) => e.isActive(p) && e.isClear(p)).map((p) => p.id).join();

const keyOf = (s: State) =>
  [...s.present].sort().map((id) => `${id}:${(s.gapAngle[id] ?? s.offset[id]).toFixed(4)}`).join(',') + '|' + [...s.detached].sort().join(',');

/**
 * `opts.slack = 0` searches without pin sliding: much faster, and any solution it finds also works
 * with sliding (sliding only adds moves). Lint and the generator use that; replay tests confirm.
 * `from` starts the search from a mid-game board instead of the level's start (the hint fallback).
 */
export function solve(level: LevelDef, maxStates = 200_000, opts: EngineOptions = {}, from?: State): SolveResult {
  const engine = new Engine(level, opts);
  if (from) engine.restore(from);
  const start = engine.snapshot();
  const seen = new Set([keyOf(start)]);
  let frontier: { state: State; path: Move[] }[] = [{ state: start, path: [] }];

  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { state, path } of frontier) {
      engine.restore(state);
      const cleared = clearPins(engine);
      const moves: [string, number, boolean, boolean?][] = []; // id, delta, is a bar, the long way round
      for (const id of state.present) {
        if (engine.bars.has(id)) {
          moves.push([id, SLIDE, true], [id, -SLIDE, true]);
          continue;
        }
        const cur = state.gapAngle[id];
        for (const a of aims(engine, id)) {
          const d = angDelta(cur, a);
          if (Math.abs(d) > 1e-6) moves.push([id, d, false], [id, d - Math.sign(d) * TAU, false, true]);
        }
        if (!engine.canRotate(id)) moves.push([id, NUDGE, false], [id, -NUDGE, false]);
      }
      let shortLocked = false; // whether the move just before (the short way to the same aim) was cut short
      for (const [id, delta, isBar, long] of moves) {
        if (long && !shortLocked) continue; // the short way got there: the long way adds nothing
        engine.restore(state);
        const res = isBar ? engine.slideBy(id, delta) : engine.rotateBy(id, delta);
        shortLocked = !res.ok || res.events.some((e) => e.type === 'locked');
        if (!res.ok) continue;
        if (Math.abs(delta) === NUDGE && !res.events.some((e) => e.type === 'departed') && clearPins(engine) === cleared) continue;
        const move: Move = isBar
          ? { bar: id, offset: engine.state.offset[id] }
          : { ring: id, gapAngle: engine.state.present.has(id) ? engine.state.gapAngle[id] : wrap(state.gapAngle[id] + delta) };
        if (long && 'ring' in move) move.turn = turned(state.gapAngle[id], move.gapAngle, delta, engine.state.present.has(id));
        const path2 = [...path, move];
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
