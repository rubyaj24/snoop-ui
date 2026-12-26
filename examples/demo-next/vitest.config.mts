import { defineConfig } from 'vitest/config';

// The Next tsconfig uses `jsx: preserve`, so tell Vite (oxc) to compile JSX itself.
export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
});
