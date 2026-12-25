import react from '@vitejs/plugin-react';
import snoop from 'snoop-ui/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), snoop()],
});
