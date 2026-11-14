import { defineConfig } from 'vite';

// The agent is served to the browser as a single virtual module, so it must be
// self-contained: the `@snoopui/core/runtime/*` helpers are bundled in instead
// of left as bare imports the host app would have to resolve.
export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'SnoopAgent',
      formats: ['es'],
      fileName: () => 'agent.js',
    },
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    sourcemap: true,
    target: 'es2022',
  },
});
