import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'src/**/*.test.ts',
            'e2e/**/*.test.ts',
            'scripts/**/*.test.ts',
            '*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'interface',
          environment: 'happy-dom',
          include: [
            'src/renderer/**/*.test.tsx',
            'src/web/**/*.test.tsx',
            'src/remote/**/*.test.tsx',
          ],
          setupFiles: ['src/renderer/test-setup.ts'],
          unstubGlobals: true,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      // Entry files only wire Electron and the DOM together; the Playwright
      // smoke test covers them.
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/renderer/test-setup.ts',
        'src/main/index.ts',
        'src/preload/index.ts',
        'src/renderer/main.tsx',
        'src/remote/main.tsx',
        // GPU code: only the smoke test can reach WebGPU.
        'src/runtime/render-worker.ts',
        'src/runtime/shaders.ts',
        'src/domain/test-ids.ts',
        'src/renderer/test-kit.tsx',
        'src/runtime/fake-gpu.ts',
        'src/**/*.d.ts',
      ],
    },
  },
});
