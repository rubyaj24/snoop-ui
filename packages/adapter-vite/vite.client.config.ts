import { resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

// The dashboard source still lives in the repo-level `src/client`. It is built
// into this package so the published adapter ships the `/ui` assets.
export default defineConfig({
  root: resolve(import.meta.dirname, '..', '..', 'src', 'client'),
  base: '/__snoop/',
  plugins: [preact()],
  build: {
    outDir: resolve(import.meta.dirname, 'dist', 'client'),
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2022',
  },
});
