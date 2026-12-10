import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    include: ['scripts/style-compare/record-fixture.test.tsx'],
    setupFiles: ['src/renderer/test-setup.ts'],
  },
});
