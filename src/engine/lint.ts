// Level lint (gameplan 6.6): structural and geometric checks for a LevelDef.
// Used by tests now, and by the level tools and editor later. Errors make a level
// unplayable; warnings point at geometry worth a second look.
import { Engine, pinEnd } from './Engine.ts';
import { solve } from './solver.ts';
import type { LevelDef } from './types.ts';

export interface LintResult { errors: string[]; warnings: string[]; }

/** `skipSolver`: leave out the (slowest) solvability check, for callers that run the solver themselves. */
export function lintLevel(level: LevelDef, { skipSolver = false } = {}): LintResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rings = new Map(level.rings.map((r) => [r.id, r]));

  for (const [kind, list] of [['ring', level.rings], ['pin', level.pins]] as const) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) errors.push(`duplicate ${kind} id "${id}"`);
      seen.add(id);
    }
  }

  let refsOk = true;
  for (const p of level.pins) {
    const owner = rings.get(p.owner);
    const held = rings.get(p.held);
    if (!owner || !held || owner === held) {
      errors.push(`pin ${p.id}: owner "${p.owner}" and held "${p.held}" must be two existing rings`);
      refsOk = false;
      continue;
    }
    const [x, y] = pinEnd(p, owner);
    const off = Math.abs(Math.hypot(x - held.cx, y - held.cy) - held.r);
    if (off > held.tube) errors.push(`pin ${p.id}: stub end is ${off.toFixed(1)} from ring ${held.id}'s tube (max ${held.tube})`);
    if (held.gapHalf === null) errors.push(`pin ${p.id}: holds closed ring ${held.id}, which can never clear it`);
  }

  if (refsOk) {
    const engine = new Engine(level);
    for (const r of level.rings) if (engine.isFree(r.id)) errors.push(`ring ${r.id} would depart before any move`);
  }

  if (!skipSolver && !errors.length && !solve(level, 200_000, { slack: 0 }).solution) errors.push('the solver found no solution'); // slack 0: fast, and still valid with sliding

  // Rings sit side by side and are joined only by pins (as in the reference boards); tubes that
  // overlap would pass through each other when a ring turns or slides out.
  for (let i = 0; i < level.rings.length; i++) {
    for (let j = i + 1; j < level.rings.length; j++) {
      const a = level.rings[i];
      const b = level.rings[j];
      const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
      const t = a.tube + b.tube;
      if (d < a.r + b.r + t && d > Math.abs(a.r - b.r) - t) warnings.push(`rings ${a.id} and ${b.id} overlap`);
    }
  }

  return { errors, warnings };
}
