// Registry: the shipped levels, in play order (file name order: level-001.json, level-002.json, ...).
// ORIGINAL levels only. Never import anything from fixtures/ or reference/ here (a test checks).
import type { LevelDef } from '../engine/types.ts';
import { parseLevel } from './LevelLoader.ts';

const files = import.meta.glob<unknown>('./level-*.json', { eager: true, import: 'default' });

export const LEVELS: readonly LevelDef[] = Object.keys(files)
  .sort()
  .map((path) => parseLevel(files[path], path));
