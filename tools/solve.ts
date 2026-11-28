// Solver CLI (gameplan 10.3). Dev only.
//   npm run solve -- src/levels/level-012.json
// Prints the shortest solution (ring and gap angle in degrees: 0 = right, 90 = up) and the
// number of states searched, a rough difficulty signal. Searches without pin sliding (fast; the
// moves also work with sliding, but a sliding nudge might make some levels a move shorter).
import { readFileSync } from 'node:fs';
import { solve } from '../src/engine/solver.ts';
import { parseLevel } from '../src/levels/LevelLoader.ts';

const file = process.argv[2];
if (!file) {
  console.log('usage: npm run solve -- <level.json>');
  process.exit(1);
}
const level = parseLevel(JSON.parse(readFileSync(file, 'utf8')), file);
const t0 = performance.now();
const { solution, explored } = solve(level, 200_000, { slack: 0 });
const ms = (performance.now() - t0).toFixed(0);
if (!solution) {
  console.log(`No solution found (${explored} states, ${ms} ms)`);
  process.exit(1);
}
console.log(`${level.title ?? level.id}: ${solution.length} moves, ${explored} states, ${ms} ms`);
solution.forEach((m, i) => console.log(`${String(i + 1).padStart(3)}. ` + ('bar' in m ? `slide bar ${m.bar} to ${m.offset.toFixed(0)}` : `ring ${m.ring} gap to ${Math.round((m.gapAngle * 180) / Math.PI + 360) % 360} deg`)));
