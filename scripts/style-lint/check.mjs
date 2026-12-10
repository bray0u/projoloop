import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import { sheets } from '../../stylelint.config.mjs';

const knownPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'known.json',
);

/**
 * @typedef {Record<string, Record<string, number>>} Counts
 */

/** @param {(Record<string, unknown> | undefined)[]} records */
const keysOf = (...records) =>
  [...new Set(records.flatMap((record) => Object.keys(record ?? {})))].sort();

/**
 * @param {Counts} found
 * @param {Counts} known
 * @returns {{ more: string[]; fewer: string[] }}
 */
export function compare(found, known) {
  const more = [];
  const fewer = [];
  for (const sheet of keysOf(found, known)) {
    for (const rule of keysOf(found[sheet], known[sheet])) {
      const now = found[sheet]?.[rule] ?? 0;
      const before = known[sheet]?.[rule] ?? 0;
      const line = `${sheet}: ${rule} ${String(before)} -> ${String(now)}`;
      if (now > before) more.push(line);
      if (now < before) fewer.push(line);
    }
  }
  return { more, fewer };
}

/**
 * @param {{ source?: string; warnings: { rule: string; line: number; text: string }[] }[]} results
 * @returns {{ counts: Counts; lines: string[] }}
 */
export function tally(results) {
  /** @type {Counts} */
  const counts = {};
  const lines = [];
  for (const { source, warnings } of results) {
    const sheet = path.basename(source ?? '');
    for (const { rule, line, text } of warnings) {
      const mine = (counts[sheet] ??= {});
      mine[rule] = (mine[rule] ?? 0) + 1;
      lines.push(`${sheet}:${String(line)} ${text}`);
    }
  }
  return { counts, lines };
}

const lintSheets = async () =>
  tally(
    (
      await stylelint.lint({
        files: [...sheets.include, ...sheets.exclude.map((glob) => `!${glob}`)],
      })
    ).results,
  );

/**
 * @typedef {{ why: Record<string, string>; sheets: Counts }} Known
 * @param {{
 *   args: string[];
 *   lint: () => Promise<{ counts: Counts; lines: string[] }>;
 *   readKnown: () => Known;
 *   writeKnown: (known: Known) => void;
 *   log: (line: string) => void;
 *   error: (line: string) => void;
 * }} parts
 * @returns {Promise<number>}
 */
export async function run({ args, lint, readKnown, writeKnown, log, error }) {
  const { counts, lines } = await lint();
  if (args[0] === '--list') {
    for (const line of lines.filter((line) => line.startsWith(args[1] ?? '')))
      log(line);
    return 0;
  }
  const known = readKnown();
  const { more, fewer } = compare(counts, known.sheets);
  /** @param {string} title @param {string[]} findings @param {string} hint */
  const refuse = (title, findings, hint) => {
    for (const line of [title, ...findings.map((line) => '  ' + line), hint])
      error(line);
    return 1;
  };
  if (more.length > 0)
    return refuse(
      'Style lint: new findings (known -> now).',
      more,
      'See them: node scripts/style-lint/check.mjs --list <sheet>. The rules: docs/ui-ux/foundations/interface-rules.md.',
    );
  if (fewer.length > 0 && args[0] !== '--update')
    return refuse(
      'Style lint: fewer findings than known.json says.',
      fewer,
      'Lower them: node scripts/style-lint/check.mjs --update',
    );
  if (args[0] === '--update') writeKnown({ why: known.why, sheets: counts });
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await run({
    args: process.argv.slice(2),
    lint: lintSheets,
    readKnown: () => {
      /** @type {unknown} */
      const read = JSON.parse(readFileSync(knownPath, 'utf8'));
      return /** @type {Known} */ (read);
    },
    writeKnown: (known) => {
      writeFileSync(knownPath, JSON.stringify(known, null, 2) + '\n');
    },
    log: console.log,
    error: console.error,
  });
