import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), snoop()],
  server: {
    port: 5173,
    strictPort: true,
  },
});