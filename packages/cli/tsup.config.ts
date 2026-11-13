import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { cli: 'src/cli/index.ts' },
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['@rubyaj24/core', './package.json'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
