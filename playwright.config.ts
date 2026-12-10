import { defineConfig } from '@playwright/test';

// End-to-end and GPU smoke tests against the built Electron app.
// Run `npm run build` first.
// One folder per run for effect-look's pictures. Set here, in
// the runner, so every worker (restarted after a failed test) gets it.
process.env['PROJOLOOP_LOOK_RUN'] ??= new Date()
  .toISOString()
  .replaceAll(':', '-')
  .slice(0, 19);

export default defineConfig({
  testDir: 'e2e',
  // `e2e/*.test.ts` are unit tests of the e2e helpers, run by Vitest.
  testMatch: '**/*.spec.ts',
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  // One app at a time: several app windows decoding and drawing at once
  // have lost the GPU device on this machine (owed investigation).
  workers: 1,
});
