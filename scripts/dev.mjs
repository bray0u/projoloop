import { spawn } from 'node:child_process';
import process from 'node:process';
import { build, createServer } from 'vite';

await build({ configFile: 'vite.remote.config.ts' });
await build({ configFile: 'vite.main.config.ts' });
await build({ configFile: 'vite.preload.config.ts' });

const server = await createServer({ configFile: 'vite.renderer.config.ts' });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('The Vite dev server has no local address.');

const child = spawn(process.execPath, ['node_modules/electron/cli.js', '.'], {
  stdio: 'inherit',
  env: { ...process.env, PROJOLOOP_DEV_SERVER_URL: url },
});
child.on('exit', (code) => {
  void server.close().then(() => process.exit(code ?? 0));
});
