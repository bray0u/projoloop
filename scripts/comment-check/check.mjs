import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  ROOT,
  findComments,
  listed,
  stagedSources,
  trackedSources,
} from './comments.mjs';

export const HOOK =
  '#!/bin/sh\nexec node scripts/comment-check/check.mjs --staged\n';

export const hooksFolder = () =>
  path.resolve(
    ROOT,
    execFileSync('git', ['rev-parse', '--git-path', 'hooks'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim(),
  );

/** @param {string} folder */
export const hookInstalled = (folder) => {
  const file = path.join(folder, 'pre-commit');
  return existsSync(file) && readFileSync(file, 'utf8') === HOOK;
};

/**
 * @param {string} folder
 * @returns {string | undefined}
 */
export function install(folder) {
  const file = path.join(folder, 'pre-commit');
  if (existsSync(file) && readFileSync(file, 'utf8') !== HOOK)
    return `${file} holds another pre-commit hook: not overwritten. Join the two by hand.`;
  writeFileSync(file, HOOK);
  chmodSync(file, 0o755);
  return undefined;
}

/**
 * @typedef {import('./comments.mjs').Source} Source
 * @typedef {import('./comments.mjs').Finding} Finding
 * @typedef {(file: string) => string | undefined} Read
 * @typedef {Record<string, unknown>} Given
 */

/** @param {unknown} value */
const textOf = (value) => (typeof value === 'string' ? value : undefined);

/** @param {string} target */
function projectFile(target) {
  const relative = path.relative(ROOT, target);
  return relative.startsWith('..') || path.isAbsolute(relative)
    ? undefined
    : relative.split(path.sep).join('/');
}

/**
 * @param {Given} given
 * @param {string | undefined} now
 */
function afterEdit(given, now) {
  const before = textOf(given.old_string);
  const after = textOf(given.new_string);
  if (after === undefined || !before || !now?.includes(before))
    return undefined;
  return given.replace_all === true
    ? now.split(before).join(after)
    : now.replace(before, () => after);
}

/** @type {Record<string, (given: Given, read: Read, target: string) => string | undefined>} */
const TEXT_AFTER = {
  Write: (given) => textOf(given.content),
  Edit: (given, read, target) => afterEdit(given, read(target)),
};

/** @param {unknown} tool */
const textAfterFor = (tool) =>
  typeof tool === 'string' && Object.hasOwn(TEXT_AFTER, tool)
    ? TEXT_AFTER[tool]
    : undefined;

/**
 * @param {unknown} input
 * @param {Read} read
 * @returns {Source | undefined}
 */
export function editedSource(input, read) {
  const { tool_name: tool, tool_input: given } =
    /** @type {{ tool_name?: unknown, tool_input?: Given | null }} */ (
      input ?? {}
    );
  const target = textOf(given?.file_path);
  const file = target && projectFile(target);
  const text = file && given && textAfterFor(tool)?.(given, read, target);
  return text === undefined || !file ? undefined : { file, text };
}

/**
 * @param {Finding[]} found
 * @returns {string | undefined}
 */
export function hookAnswer(found) {
  if (found.length === 0) return undefined;
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: [
        'This edit adds a comment, and the code holds none (AGENTS.md, Comments): a barrier holds the fact, else a Code notes doc.',
        ...listed(found),
      ].join('\n'),
    },
  });
}

/** @param {string} file */
const readOrNothing = (file) =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined;

/**
 * @param {string} raw
 * @param {Read} read
 * @returns {Promise<string | undefined>}
 */
export async function answerHook(raw, read) {
  try {
    const source = editedSource(JSON.parse(raw.trimStart()), read);
    return source && hookAnswer(await findComments([source]));
  } catch {
    return undefined;
  }
}

/**
 * @param {Finding[]} found
 * @returns {string[]}
 */
export const report = (found) =>
  found.length === 0
    ? []
    : [
        'Comments found, and the code holds none (AGENTS.md, Comments):',
        ...listed(found),
      ];

/** @type {Record<string, () => number | Promise<number>>} */
const MODES = {
  '--install': () => {
    const refused = install(hooksFolder());
    if (refused) console.error(refused);
    return refused ? 1 : 0;
  },
  '--hook': async () => {
    const answer = await answerHook(readFileSync(0, 'utf8'), readOrNothing);
    if (answer) console.log(answer);
    return 0;
  },
  '--staged': () => check(stagedSources(), console.error),
};

/**
 * @param {Source[]} sources
 * @param {(line: string) => void} error
 */
export async function check(sources, error) {
  const lines = report(await findComments(sources));
  for (const line of lines) error(line);
  return lines.length === 0 ? 0 : 1;
}

/** @param {string} mode */
const run = (mode) =>
  Object.hasOwn(MODES, mode)
    ? MODES[mode]()
    : check(trackedSources(), console.error);

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await run(process.argv[2] ?? '');
