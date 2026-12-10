import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The React interface. Served from app:// in the app, or by the dev server.
export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
  },
});
