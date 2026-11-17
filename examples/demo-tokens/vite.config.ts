import snoop from '@snoopui/adapter-vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [snoop(), react()],
});
