import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import process from 'node:process';
import { pickSpecs } from '../e2e/pick.ts';

const args = process.argv.slice(2);
/** @param {string} name */
const flag = (name) => {
  const at = args.indexOf(name);
  if (at === -1) return false;
  args.splice(at, 1);
  return true;
};
const list = flag('--list');
const noBuild = flag('--no-build');
const sinceAt = args.indexOf('--since');
const since = sinceAt === -1 ? undefined : args.splice(sinceAt, 2)[1];

/** @param {string[]} rest */
const git = (...rest) =>
  execFileSync('git', rest, { encoding: 'utf8' }).split('\n').filter(Boolean);
const files =
  args.length > 0
    ? args
    : [
        ...git('diff', '--name-only', since ?? 'HEAD'),
        ...git('ls-files', '--others', '--exclude-standard'),
      ];

const all = readdirSync('e2e')
  .filter((name) => name.endsWith('.spec.ts'))
  .map((name) => name.slice(0, -'.spec.ts'.length))
  .filter((name) => name !== 'stress');
const { specs, unknown } = pickSpecs(files, all);

console.log(`${String(files.length)} changed files.`);
for (const file of unknown)
  console.log(`No rule for ${file}: add one to e2e/pick.ts.`);
if (specs.length === 0) {
  console.log('No spec covers this change.');
  process.exit(unknown.length > 0 ? 1 : 0);
}
console.log(`Specs: ${specs.join(', ')}`);
if (list) process.exit(0);

/**
 * @param {string} command
 * @param {string[]} rest
 */
const run = (command, rest) =>
  spawnSync(command, rest, { stdio: 'inherit', shell: true }).status ?? 1;
if (!noBuild && run('npm', ['run', 'build', '--silent']) !== 0) process.exit(1);
process.exit(
  run('npx', [
    'playwright',
    'test',
    ...specs.map((spec) => `e2e/${spec}.spec.ts`),
  ]),
);
