// Level lint (gameplan 6.6): structural and geometric checks for a LevelDef.
// Used by tests now, and by the level tools and editor later. Errors make a level
// unplayable; warnings point at geometry worth a second look.
// (The "solver finds a solution" rule joins when the solver is built.)
import { Engine, pinEnd } from './Engine';
import type { LevelDef } from './types';

export interface LintResult { errors: string[]; warnings: string[]; }

export function lintLevel(level: LevelDef): LintResult {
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

  // Interlocked rings cross cleanly. Tangent or coincident circles make tubes rub along each other.
  for (let i = 0; i < level.rings.length; i++) {
    for (let j = i + 1; j < level.rings.length; j++) {
      const a = level.rings[i];
      const b = level.rings[j];
      const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
      const touch = a.tube + b.tube;
      if (Math.abs(d - (a.r + b.r)) < touch || Math.abs(d - Math.abs(a.r - b.r)) < touch) {
        warnings.push(`rings ${a.id} and ${b.id} touch or overlap instead of crossing`);
      }
    }
  }

  return { errors, warnings };
}
