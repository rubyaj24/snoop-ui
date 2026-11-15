import { defineConfig } from 'vite';

// The agent is served by the Snoop server at `/__snoop/agent.js`
// It connects directly to the Snoop server at 127.0.0.1:PORT
export default defineConfig({
  build: {
    lib: {
      entry: 'src/agent-entry.ts',
      name: 'SnoopAgent',
      formats: ['es'],
      fileName: () => 'agent.js',
    },
    outDir: 'dist/agent',
    emptyOutDir: true,
    minify: false,
    sourcemap: true,
    target: 'es2022',
  },
});
