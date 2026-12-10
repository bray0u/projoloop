import {
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';

const out = 'dist/web';

/** @param {string} text */
const escaped = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;');

/**
 * @param {string} html
 * @param {string} [look]
 */
export function reshape(html, look) {
  const head = /<head>([\s\S]*)<\/head>/.exec(html)?.[1] ?? '';
  const body = /<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '';
  const pick = (/** @type {RegExp} */ tag) =>
    (head.match(tag) ?? []).join('\n');
  const note = look
    ? body.replace(
        '<div id="page-note">',
        `<div id="page-note" data-look="${escaped(look)}">`,
      )
    : body;
  return [
    pick(/<title>[\s\S]*?<\/title>/g),
    pick(/<link\b[^>]*rel="stylesheet"[^>]*>/g),
    note.trim(),
    pick(/<script\b[^>]*><\/script>/g),
    '',
  ].join('\n');
}

/**
 * @param {{ user: string; home: string; cwd: string }} machine
 */
export function privateTerms({ user, home, cwd }) {
  const both = (/** @type {string} */ place) => [
    place.replaceAll('\\', '/'),
    place.replaceAll('/', '\\'),
  ];
  const terms = [user, ...both(home), ...both(cwd)];
  return [...new Set(terms.filter((term) => term.length >= 3))];
}

/**
 * @param {{ name: string; text: string }[]} files
 * @param {string[]} terms
 */
export function hits(files, terms) {
  return files.flatMap(({ name, text }) => {
    const lower = text.toLowerCase();
    return terms
      .filter((term) => lower.includes(term.toLowerCase()))
      .map((term) => `${name}: ${term}`);
  });
}

/** @param {string} dir @returns {string[]} */
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? walk(file) : [file];
  });

/**
 * @param {{
 *   args: string[];
 *   build: () => Promise<unknown>;
 *   disk: {
 *     read: (name: string) => string;
 *     write: (name: string, text: string) => unknown;
 *     remove: (name: string) => unknown;
 *     files: () => { name: string; text: string }[];
 *   };
 *   machine: { user: string; home: string; cwd: string };
 *   log: (line: string) => void;
 *   error: (line: string) => void;
 * }} parts
 * @returns {Promise<number>}
 */
export async function run({ args, build, disk, machine, log, error }) {
  const look = args[0] === '--look' ? args[1] : undefined;
  await build();
  disk.write('page.html', reshape(disk.read('index.html'), look));
  disk.remove('index.html');

  const files = disk.files();
  const found = hits(files, privateTerms(machine));
  if (found.length > 0) {
    error('Not to publish: a built file names this computer.');
    for (const line of found) error('  ' + line);
    return 1;
  }
  log(`Built ${out}: page.html and ${String(files.length - 1)} files.`);
  for (const { name } of files) if (name !== 'page.html') log(name);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await run({
    args: process.argv.slice(2),
    build: () =>
      viteBuild({ configFile: 'vite.web.config.ts', logLevel: 'warn' }),
    disk: {
      read: (name) => readFileSync(path.join(out, name), 'utf8'),
      write: (name, text) => {
        writeFileSync(path.join(out, name), text);
      },
      remove: (name) => {
        rmSync(path.join(out, name));
      },
      files: () =>
        walk(out).map((file) => ({
          name: path.relative(out, file).split(path.sep).join('/'),
          text: readFileSync(file, 'latin1'),
        })),
    },
    machine: {
      user: os.userInfo().username,
      home: os.homedir(),
      cwd: process.cwd(),
    },
    log: console.log,
    error: console.error,
  });
