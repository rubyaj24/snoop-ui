import { defineConfig } from 'vitest/config';

/**
 * Browser-driven checks. They need the built plugin and runtime agent, so they
 * run after `pnpm build` instead of with the unit suite.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/browser/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 90_000,
    fileParallelism: false,
  },
});
