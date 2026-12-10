import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The interface as a page, with a stand-in for the desktop side.
export default defineConfig({
  root: 'src/web',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
    // The page's host loads no font file: the fonts go inside the style
    // sheet. Everything else stays a file (the workers must).
    assetsInlineLimit: (file) => file.endsWith('.woff2'),
  },
});
