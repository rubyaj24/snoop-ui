import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Only the dashboard client lives in the root package. The scanner, server,
    // runtime, and rules tests moved to packages/core/tests with their sources.
    include: ['tests/unit/client-*.test.ts', 'src/client/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
  },
});
