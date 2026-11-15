import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/register.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['next', 'webpack', '@snoopui/core', '@snoopui/unplugin'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
