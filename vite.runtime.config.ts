import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(process.cwd(), 'src/runtime/index.ts'),
      name: 'SnoopAgent',
      formats: ['es'],
      fileName: () => 'agent.js',
    },
    outDir: resolve(process.cwd(), 'dist/runtime'),
    emptyOutDir: true,
    minify: 'esbuild',
    sourcemap: true,
    target: 'es2022',
  },
});
