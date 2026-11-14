import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: 'src/agent.ts',
      name: 'SnoopAgent',
      formats: ['es'],
      fileName: 'agent',
    },
    outDir: 'dist',
    minify: false,
    sourcemap: true,
    rollupOptions: {
      external: ['@snoop-ui/core', '@snoop-ui/core/runtime/measure.js', '@snoop-ui/core/runtime/overlay.js', '@snoop-ui/core/runtime/protocol.js'],
      output: {
        dir: 'dist',
        entryFileNames: 'agent.js',
      },
    },
  },
});