// Level lint (gameplan 6.6): structural and geometric checks for a LevelDef.
// Used by tests now, and by the level tools and editor later. Errors make a level
// unplayable; warnings point at geometry worth a second look.
import { Engine, distToBar, pinEnd } from './Engine.ts';
import { solve } from './solver.ts';
import { angDist } from './angles.ts';
import { PIN_HALF_WIDTH } from './config.ts';
import type { LevelDef } from './types.ts';

export interface LintResult { errors: string[]; warnings: string[]; }

/** `skipSolver`: leave out the (slowest) solvability check, for callers that run the solver themselves. */
export function lintLevel(level: LevelDef, { skipSolver = false } = {}): LintResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rings = new Map(level.rings.map((r) => [r.id, r]));

  const bars = new Map((level.bars ?? []).map((b) => [b.id, b]));
  for (const id of bars.keys()) if (rings.has(id)) errors.push(`bar id "${id}" is also a ring id`);
  for (const [kind, list] of [['ring', level.rings], ['pin', level.pins], ['bar', level.bars ?? []]] as const) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) errors.push(`duplicate ${kind} id "${id}"`);
      seen.add(id);
    }
  }

  let refsOk = true;
  for (const p of level.pins) {
    const owner = rings.get(p.owner);
    // A stub starts on its owner's tube: in the owner's own gap it would float beside the opening (attach is gap-relative).
    if (owner && owner.gapHalf !== null && angDist(p.attach, 0) < owner.gapHalf + PIN_HALF_WIDTH) errors.push(`pin ${p.id}: stub sits in its owner ${owner.id}'s gap`);
    const heldBar = bars.get(p.held);
    if (owner && heldBar) { // a stub hooking a bar (6.3b)
      const [x, y] = pinEnd(p, owner);
      const off = distToBar(heldBar, 0, x, y);
      if (off > heldBar.width) errors.push(`pin ${p.id}: stub end is ${off.toFixed(1)} from bar ${heldBar.id} (max ${heldBar.width})`);
      continue;
    }
    const held = rings.get(p.held);
    if (!owner || !held || owner === held) {
      errors.push(`pin ${p.id}: owner "${p.owner}" and held "${p.held}" must be a ring and another ring or bar`);
      refsOk = false;
      continue;
    }
    const [x, y] = pinEnd(p, owner);
    const off = Math.abs(Math.hypot(x - held.cx, y - held.cy) - held.r);
    if (off > held.tube) errors.push(`pin ${p.id}: stub end is ${off.toFixed(1)} from ring ${held.id}'s tube (max ${held.tube})`);
    if (held.gapHalf === null) errors.push(`pin ${p.id}: holds closed ring ${held.id}, which can never clear it`);
  }

  for (const b of bars.values()) {
    if (b.points.length < 2) errors.push(`bar ${b.id}: needs at least two points`);
    if (!b.clamps.length) errors.push(`bar ${b.id}: needs at least one clamp, or it starts free`);
    for (const [x, y] of b.clamps) if (distToBar(b, 0, x, y) > b.width) errors.push(`bar ${b.id}: a clamp at (${x}, ${y}) is not on the bar`);
  }

  if (refsOk && !errors.length) {
    const engine = new Engine(level);
    for (const r of level.rings) if (engine.isFree(r.id)) errors.push(`ring ${r.id} would depart before any move`);
    for (const r of level.rings) for (const b of bars.keys()) if (engine.hits(r.id, b)) errors.push(`bar ${b} starts inside ring ${r.id}'s tube`);
    const ids = [...bars.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++)
      if (engine.barsTouch(ids[i], ids[j])) errors.push(`bars ${ids[i]} and ${ids[j]} start overlapping (R11)`);
  }

  if (!skipSolver && !errors.length && !solve(level, 200_000, { slack: 0 }).solution && !solve(level, 200_000).solution)
    errors.push('the solver found no solution'); // slack 0 first: fast, and still valid with sliding; some boards need sliding (R10)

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
