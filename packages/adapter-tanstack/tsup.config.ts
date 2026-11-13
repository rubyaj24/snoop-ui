import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['@tanstack/start', 'vite', '@rubyaj24/core', '@rubyaj24/unplugin'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
