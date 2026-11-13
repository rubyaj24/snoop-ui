import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['@rubyaj24/core', 'unplugin', '@rubyaj24/adapter-vite'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
