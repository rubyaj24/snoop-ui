import { defineConfig } from 'tsup';

const shared = {
  format: ['esm'] as const,
  dts: true,
  splitting: false,
  sourcemap: true,
  external: ['next', 'webpack', '@snoopui/core', '@snoopui/adapter-vite'],
  platform: 'node' as const,
  target: 'node22' as const,
  tsconfig: './tsconfig.json',
};

export default defineConfig([
  {
    ...shared,
    entry: ['src/index.ts', 'src/register.ts', 'src/production-stub.ts'],
    clean: true,
  },
  {
    // Webpack and Turbopack loaders are CommonJS modules in Next.js.
    ...shared,
    entry: ['src/loader.ts', 'src/missing-module.ts'],
    format: ['cjs'],
    dts: false,
    clean: false,
    outExtension: () => ({ js: '.cjs' }),
  },
]);
