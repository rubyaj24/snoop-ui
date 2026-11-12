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
      external: [],
      output: {
        dir: 'dist',
        entryFileNames: 'agent.js',
      },
    },
  },
});