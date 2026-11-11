import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import snoop from 'snoop-ui/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), snoop()],
});
