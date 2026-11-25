// Build guard (gameplan 7.5): fails if anything from reference/ or the private
// fixtures leaks into dist/. Runs automatically at the end of `npm run build`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : [p];
});

// Markers: the fixture flag, the reference site, every reference file name and puzzle hash,
// and each private fixture's id.
const markers = new Set(['fixtureOnly', 'rotate-rings.com']);
for (const dir of ['reference', 'fixtures/reference'].filter(existsSync)) {
  for (const f of files(dir)) {
    const name = f.split(/[\/]/).pop();
    if (/\.(webp|png|jpe?g|mp4)$/i.test(name)) markers.add(name);
    for (const hash of name.match(/[0-9a-f]{32}/g) ?? []) markers.add(hash);
    if (dir === 'fixtures/reference' && name.endsWith('.json')) markers.add(`"${JSON.parse(readFileSync(f, 'utf8')).id}"`);
  }
}

const hits = files('dist').flatMap((f) => {
  const text = readFileSync(f, 'latin1');
  return [...markers].filter((m) => f.includes(m) || text.includes(m)).map((m) => `${f}: ${m}`);
});

if (hits.length) {
  console.error('Reference material found in dist/:\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`check:no-reference OK (${markers.size} markers)`);
