import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import snoop from 'snoopui/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), snoop()],
});
