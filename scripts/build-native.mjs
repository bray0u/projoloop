import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const gyp = process.env.npm_config_node_gyp;
if (!gyp || !existsSync(gyp)) {
  console.error('build:native: run it through npm (npm run build:native).');
  process.exit(1);
}
const folder = fileURLToPath(new URL('../native/link', import.meta.url));
const run = spawnSync(process.execPath, [gyp, 'rebuild'], {
  cwd: folder,
  stdio: 'inherit',
});
process.exit(run.status ?? 1);
