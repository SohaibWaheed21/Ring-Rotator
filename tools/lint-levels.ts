// Level lint CLI (gameplan 6.6). Dev only.
//   npm run lint:levels                 -> every src/levels/*.json
//   npm run lint:levels -- a.json b.json -> just those files
// Prints errors and warnings per level plus the solver's move count; exits 1 if any level has errors.
import { readFileSync, readdirSync } from 'node:fs';
import { lintLevel } from '../src/engine/lint.ts';
import { solve } from '../src/engine/solver.ts';
import { parseLevel } from '../src/levels/LevelLoader.ts';

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync('src/levels').filter((f) => f.endsWith('.json')).sort().map((f) => `src/levels/${f}`);

let failed = 0;
for (const file of files) {
  try {
    const level = parseLevel(JSON.parse(readFileSync(file, 'utf8')), file);
    const { errors, warnings } = lintLevel(level, { skipSolver: true });
    const { solution, explored } = errors.length ? { solution: null, explored: 0 } : solve(level, 200_000, { slack: 0 }); // fast; valid with sliding too
    if (!errors.length && !solution) errors.push('the solver found no solution');
    console.log(`${errors.length ? 'FAIL' : 'ok  '} ${file}${solution ? `  (${solution.length} moves, ${explored} states)` : ''}`);
    for (const m of errors) console.log(`       error: ${m}`);
    for (const m of warnings) console.log(`       warn:  ${m}`);
    if (errors.length) failed++;
  } catch (err) {
    console.log(`FAIL ${file}\n       ${(err as Error).message}`);
    failed++;
  }
}
console.log(failed ? `\n${failed} of ${files.length} levels failed` : `\nAll ${files.length} levels pass`);
process.exit(failed ? 1 : 0);
