// Architecture guard (gameplan 5.2): src/engine stays pure. It may only import its own
// files, and may not touch the DOM or Babylon, so it runs anywhere (tests, tools, a worker).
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
