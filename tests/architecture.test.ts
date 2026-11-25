// Architecture guards (gameplan 5.2, 7.5): src/engine stays pure (only its own files, no DOM,
// no Babylon), and nothing in src/ ever imports the private reference fixtures.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const dir = 'src/engine';
const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));

test.each(files)('engine/%s imports only engine files and uses no DOM', (f) => {
  const src = readFileSync(join(dir, f), 'utf8');
  for (const [, spec] of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) expect(spec).toMatch(/^\.\/(?!\.)/);
  expect(src).not.toMatch(/\b(window|document|navigator|localStorage|requestAnimationFrame)\b/);
});

const srcFiles = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|json)$/.test(f));

test('no game code imports private fixtures or reference material', () => {
  for (const f of srcFiles) {
    const src = readFileSync(join('src', f), 'utf8');
    for (const [, spec] of src.matchAll(/(?:from\s+|import\(|glob(?:<[^>]*>)?\()\s*['"]([^'"]+)['"]/g)) {
      expect(spec, `src/${f}`).not.toMatch(/fixtures|reference/);
    }
  }
});
