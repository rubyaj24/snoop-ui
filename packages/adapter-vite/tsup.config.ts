import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/vite.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['vite', '@snoopui/core', '@snoopui/unplugin', '@snoopui/runtime'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
