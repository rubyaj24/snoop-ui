import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/vite.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['vite', '@snoopui/core', '@snoopui/unplugin', '@snoopui/runtime', 'axe-core'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
  // axe-core is served to the browser as a file, not imported, so ship its
  // minified browser build next to vite.js instead of inlining the full build.
  onSuccess: async () => {
    const source = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
    copyFileSync(source, 'dist/axe.min.js');
  },
});
