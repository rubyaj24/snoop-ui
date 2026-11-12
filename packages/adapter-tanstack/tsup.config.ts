import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['@tanstack/start', 'vite', '@snoop-ui/core', '@snoop-ui/unplugin'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
