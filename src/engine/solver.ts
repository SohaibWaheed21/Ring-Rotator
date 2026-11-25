// Solver (gameplan 10.3): finds the shortest move list that clears a level, or reports that
// none exists within a state budget. Used by lint, tests, tools and the dev editor.
//
// Rotation is free, but only a few angles matter for each ring: angles where its gap covers
// one of its held pins, or a pair of pins at once. A move = turn one ring straight to one of
// those candidate angles (if the rules let it turn), then let departures happen.
// Breadth-first search over the resulting states gives the shortest solution.
import { Engine, contactAngle } from './Engine.ts';
import { angDelta, angDist, wrap } from './angles.ts';
import type { LevelDef, State } from './types.ts';

export interface Move { ring: string; gapAngle: number; }
export interface SolveResult {
  solution: Move[] | null; // null = none found within budget
  explored: number;        // states visited (a rough difficulty signal)
}

/** Gap angles worth trying for each ring: centred on each held pin, and between pin pairs that fit one gap. */
export function candidateAngles(level: LevelDef): Map<string, number[]> {
  const rings = new Map(level.rings.map((r) => [r.id, r]));
  const out = new Map<string, number[]>();
  for (const ring of level.rings) {
    if (ring.gapHalf === null) continue; // a closed ring never clears anything by turning
    const held = level.pins.filter((p) => p.held === ring.id);
    const at = held.map((p) => contactAngle(p, rings.get(p.owner)!, ring));
    const list = at.map(wrap);
    for (let i = 0; i < held.length; i++) {
      for (let j = i + 1; j < held.length; j++) {
        const room = 2 * ring.gapHalf - held[i].halfWidth - held[j].halfWidth;
        if (angDist(at[i], at[j]) <= room) list.push(wrap(at[i] + angDelta(at[i], at[j]) / 2));
      }
    }
    if (list.length) out.set(ring.id, list);
  }
  return out;
}

const keyOf = (s: State) =>
  [...s.present].sort().map((id) => `${id}:${s.gapAngle[id].toFixed(4)}`).join(',') + '|' + [...s.detached].sort().join(',');

export function solve(level: LevelDef, maxStates = 200_000): SolveResult {
  const engine = new Engine(level);
  const candidates = candidateAngles(level);
  const start = engine.snapshot();
  const seen = new Set([keyOf(start)]);
  let frontier: { state: State; path: Move[] }[] = [{ state: start, path: [] }];

  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { state, path } of frontier) {
      for (const [ring, angles] of candidates) {
        if (!state.present.has(ring)) continue;
        for (const gapAngle of angles) {
          engine.restore(state);
          if (angDist(engine.state.gapAngle[ring], gapAngle) < 1e-6) continue;
          if (!engine.rotateBy(ring, angDelta(engine.state.gapAngle[ring], gapAngle)).ok) break; // locked: no angle helps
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
    }
    frontier = next;
  }
  return { solution: null, explored: seen.size };
}
