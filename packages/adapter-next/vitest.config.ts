import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Fail any test that opens a connection to a non-loopback host.
    setupFiles: ['../core/tests/setup/no-network.ts'],
  },
});
