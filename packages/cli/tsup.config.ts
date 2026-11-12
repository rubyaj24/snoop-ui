import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { cli: 'src/cli/index.ts' },
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['@snoop-ui/core', './package.json'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
