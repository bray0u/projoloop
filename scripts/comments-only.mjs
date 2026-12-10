import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

/** @type {Partial<Record<string, ts.ScriptKind>>} */
const KINDS = {
  '.ts': ts.ScriptKind.TS,
  '.tsx': ts.ScriptKind.TSX,
  '.mjs': ts.ScriptKind.JS,
  '.js': ts.ScriptKind.JS,
};

const printer = ts.createPrinter({ removeComments: true });

/** @param {string} file @param {string} text */
export function codeOf(file, text) {
  const kind = KINDS[path.extname(file)];
  const code =
    kind === undefined
      ? text
      : printer.printFile(
          ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, kind),
        );
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

function main() {
  const [ref = 'HEAD', ...paths] = process.argv.slice(2);
  const files = git('diff', '--name-only', ref, '--', ...paths)
    .split('\n')
    .filter((file) => /\.(tsx?|m?js|css)$/.test(file));
  const differ = files.filter(
    (file) =>
      codeOf(file, git('show', `${ref}:${file}`)) !==
      codeOf(file, readFileSync(file, 'utf8')),
  );
  for (const file of differ) console.log(`code changed: ${file}`);
  console.log(
    `${String(files.length - differ.length)} of ${String(files.length)} files: comments only.`,
  );
  if (differ.length > 0) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
