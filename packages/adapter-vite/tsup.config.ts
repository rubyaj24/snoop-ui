import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/vite.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['vite', '@snoop-ui/core', '@snoop-ui/unplugin', '@snoop-ui/runtime'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
