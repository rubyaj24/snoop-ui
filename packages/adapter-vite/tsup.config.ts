import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/vite.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['vite', '@rubyaj24/core', '@rubyaj24/unplugin', '@rubyaj24/runtime'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
