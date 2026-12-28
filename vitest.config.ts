import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Only the dashboard client and the repo scripts live in the root package.
    // The scanner, server, runtime, and rules tests are in packages/core/tests.
    include: [
      'tests/unit/client-*.test.ts',
      'tests/unit/scripts-*.test.ts',
      'src/client/**/*.test.ts',
    ],
    exclude: ['node_modules/**', 'dist/**'],
  },
});
