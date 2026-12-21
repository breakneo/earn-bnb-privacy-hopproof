import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@nymproject/mix-fetch', '@nymproject/mix-tunnel']
  },
  build: {
    target: 'esnext'
  },
  server: {
    port: 5173
  }
});
