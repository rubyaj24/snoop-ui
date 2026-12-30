import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/config.ts',
    'src/scanner/index.ts',
    'src/server/http.ts',
    'src/server/ws.ts',
    'src/server/service.ts',
    'src/runtime/tagging.ts',
    'src/runtime/measure.ts',
    'src/runtime/overlay.ts',
    'src/runtime/protocol.ts',
    'src/utils/compare.ts',
    'src/utils/paths.ts',
    'src/scanner/containment.ts',
    'src/styles/provenance.ts',
  ],
  format: ['esm'],
  dts: true,
  splitting: true,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', 'vite', 'tailwindcss'],
  platform: 'node',
  target: 'node22',
  tsconfig: './tsconfig.json',
});
