import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';

// The Electron main process: one ES module, with npm packages bundled in.
export default defineConfig({
  build: {
    outDir: 'dist/main',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    lib: {
      entry: 'src/main/index.ts',
      formats: ['es'],
      fileName: 'index',
    },
    rolldownOptions: {
      external: [
        'electron',
        ...builtinModules,
        ...builtinModules.map((name) => `node:${name}`),
      ],
    },
  },
});
