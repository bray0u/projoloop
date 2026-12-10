import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GUARD = '.claude/hooks/guard/guard.mjs';

const command = (/** @type {string} */ rules) =>
  `node "$HOME/${GUARD}" ${rules}`;

const ENTRIES = [
  { matcher: 'Bash|PowerShell', rules: 'push' },
  { matcher: 'Edit|Write|NotebookEdit', rules: 'ub-mode' },
].map(({ matcher, rules }) => ({
  matcher,
  hooks: [{ type: 'command', command: command(rules), timeout: 10 }],
}));

/**
 * @typedef {{ matcher?: string, hooks?: { command?: string }[] }} Entry
 * @typedef {Record<string, unknown> & { hooks?: Record<string, Entry[]> }} Settings
 */

/** @param {Entry} entry */
const isGuard = (entry) =>
  (entry.hooks ?? []).some((hook) => (hook.command ?? '').includes(GUARD));

/**
 * @param {Settings} settings
 * @returns {Settings}
 */
export function withoutGuards(settings) {
  const { hooks, ...rest } = settings;
  if (!hooks) return settings;
  const { PreToolUse: before = [], ...others } = hooks;
  const kept = before.filter((entry) => !isGuard(entry));
  const left = { ...others, ...(kept.length > 0 && { PreToolUse: kept }) };
  return Object.keys(left).length > 0 ? { ...rest, hooks: left } : rest;
}

/**
 * @param {Settings} settings
 * @returns {Settings}
 */
export function withGuards(settings) {
  const clean = withoutGuards(settings);
  return {
    ...clean,
    hooks: {
      ...clean.hooks,
      PreToolUse: [...(clean.hooks?.PreToolUse ?? []), ...ENTRIES],
    },
  };
}

/**
 * @param {readonly string[]} args
 * @param {string} home
 */
export function main(args, home) {
  const remove = args.includes('--remove');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const claude = path.join(home, '.claude');
  const file = path.join(claude, 'settings.json');
  const folder = path.join(home, path.dirname(GUARD));
  const settings = existsSync(file)
    ? /** @type {Settings} */ (JSON.parse(readFileSync(file, 'utf8')))
    : {};
  const backup = `${file}.before-guards`;
  if (existsSync(file) && !existsSync(backup)) copyFileSync(file, backup);
  if (!remove) {
    mkdirSync(folder, { recursive: true });
    for (const name of ['decide.mjs', 'guard.mjs']) {
      copyFileSync(path.join(here, name), path.join(folder, name));
    }
  }
  const next = remove ? withoutGuards(settings) : withGuards(settings);
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  if (remove) rmSync(folder, { recursive: true, force: true });
  console.log(`${remove ? 'Removed from' : 'Installed in'} ${file}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2), os.homedir());
}
