import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'SnoopAgent',
      formats: ['es'],
      fileName: 'agent',
    },
    outDir: 'dist',
    minify: false,
    sourcemap: true,
    rollupOptions: {
      external: ['@snoopui/core', '@snoopui/core/runtime/measure.js', '@snoopui/core/runtime/overlay.js', '@snoopui/core/runtime/protocol.js'],
      output: {
        dir: 'dist',
        entryFileNames: 'agent.js',
      },
    },
  },
});