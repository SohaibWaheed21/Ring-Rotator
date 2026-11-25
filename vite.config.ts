// Vite config: dev server, production build (dist/), and Vitest settings.
// base './' lets the build run from any folder (itch.io zips, portals).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  test: { include: ['tests/**/*.test.ts'] },
});
