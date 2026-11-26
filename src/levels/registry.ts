// Registry: the shipped levels in play order. Each level has one or more board variants
// (level-012.json, level-012-b.json, ...) that share an id and a difficulty; Game deals one.
// ORIGINAL levels only. Never import anything from fixtures/ or reference/ here (a test checks).
import type { LevelDef } from '../engine/types.ts';
import { parseLevel } from './LevelLoader.ts';

const files = import.meta.glob<unknown>('./level-*.json', { eager: true, import: 'default' });
const byNumber = new Map<string, LevelDef[]>();
for (const path of Object.keys(files).sort()) {
  const num = path.match(/level-(\d+)/)![1];
  byNumber.set(num, [...(byNumber.get(num) ?? []), parseLevel(files[path], path)]);
}

export const LEVELS: readonly (readonly LevelDef[])[] = [...byNumber.keys()].sort().map((n) => byNumber.get(n)!);
