// LevelLoader: checks that raw JSON really is a schema-1 LevelDef before the engine sees it,
// with a readable message for a broken file. Shape only; rules and geometry are lint's job.
// Used by the registry (shipped levels) and anything else that loads level JSON.
import type { LevelDef } from '../engine/types.ts';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

export function parseLevel(data: unknown, source = 'level'): LevelDef {
  const fail = (msg: string): never => {
    throw new Error(`${source}: ${msg}`);
  };
  const l = data as Partial<LevelDef> | null;
  if (!l || typeof l !== 'object') fail('not an object');
  if (l!.schema !== 1) fail(`unsupported schema ${String(l!.schema)}`);
  if (!isStr(l!.id)) fail('missing id');
  if (!Array.isArray(l!.rings) || !l!.rings.length) fail('needs at least one ring');
  if (!Array.isArray(l!.pins)) fail('pins must be an array');
  l!.rings!.forEach((r, i) => {
    if (!isStr(r.id) || !isStr(r.color) || ![r.cx, r.cy, r.r, r.tube, r.gapAngle].every(isNum)) fail(`ring ${i} is malformed`);
    if (r.gapHalf !== null && !isNum(r.gapHalf)) fail(`ring ${r.id}: gapHalf must be a number or null`);
  });
  l!.pins!.forEach((p, i) => {
    if (![p.id, p.owner, p.held].every(isStr) || ![p.attach, p.len, p.halfWidth].every(isNum)) fail(`pin ${i} is malformed`);
  });
  const isPt = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(isNum);
  if (l!.bars !== undefined && !Array.isArray(l!.bars)) fail('bars must be an array');
  (l!.bars ?? []).forEach((b, i) => {
    if (![b.id, b.color].every(isStr) || ![b.width, b.axis].every(isNum) || !Array.isArray(b.points) || b.points.length < 2 ||
      !b.points.every(isPt) || !Array.isArray(b.clamps) || !b.clamps.every(isPt)) fail(`bar ${i} is malformed`);
  });
  return l as LevelDef;
}
