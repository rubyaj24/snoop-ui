import { resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(process.cwd(), 'src/client'),
  base: '/__snoop/',
  plugins: [preact()],
  build: {
    outDir: resolve(process.cwd(), 'dist/client'),
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2022',
  },
});
