import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import stylelint from 'stylelint';
import ts from 'typescript';
import tseslint from 'typescript-eslint';
import {
  ignoredPaths,
  noComments,
  noTaskComments,
} from '../../eslint.config.js';
import { commentPattern, sheets } from '../../stylelint.config.mjs';

export const ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

/**
 * @typedef {{ file: string; text: string }} Source
 * @typedef {{ file: string; line: number; message: string }} Finding
 * @typedef {{ applies: (file: string) => boolean; find: (source: Source) => Finding[] | Promise<Finding[]> }} Kind
 */

const RULE = 'AGENTS.md, Comments';

/** @param {string} text @param {number} at */
const lineAt = (text, at) => text.slice(0, at).split('\n').length;

const linter = new Linter({ cwd: ROOT });

/** @type {import('eslint').Linter.Config[]} */
const ESLINT_CONFIG = [
  { ignores: ignoredPaths },
  {
    files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'],
    languageOptions: { parser: tseslint.parser },
  },
  noTaskComments,
  noComments,
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'off',
    },
  },
];

/** @type {Kind} */
const code = {
  applies: (file) => /\.(ts|tsx|mts|cts|js|mjs|cjs)$/.test(file),
  find: ({ file, text }) =>
    linter
      .verify(text, ESLINT_CONFIG, { filename: path.join(ROOT, file) })
      .filter((message) => message.ruleId !== null)
      .map(({ line, message }) => ({ file, line, message })),
};

/** @type {Kind} */
const sheet = {
  applies: (file) =>
    sheets.include.some((glob) => path.posix.matchesGlob(file, glob)) &&
    !sheets.exclude.some((glob) => path.posix.matchesGlob(file, glob)),
  find: async ({ file, text }) => {
    const { results } = await stylelint.lint({
      code: text,
      codeFilename: path.join(ROOT, file),
      config: { rules: { 'comment-pattern': commentPattern } },
      ignoreDisables: true,
    });
    return results
      .flatMap((result) => result.warnings)
      .map(({ line, text: message }) => ({ file, line, message }));
  },
};

const SHADER_FOLDERS = ['src/effects/', 'src/masks/', 'src/runtime/'];
const COMMENT_IN_SHADER = /(?<!:)\/\/|\/\*/g;

/** @type {Kind} */
const shader = {
  applies: (file) =>
    SHADER_FOLDERS.some((folder) => file.startsWith(folder)) &&
    file.endsWith('.ts') &&
    !/\.(test|d)\.ts$/.test(file),
  find: ({ file, text }) => {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    /** @type {Finding[]} */
    const found = [];
    /** @param {ts.Node} node */
    const visit = (node) => {
      if (
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      ) {
        const opening = node.getStart(source) + 1;
        for (const match of (node.rawText ?? '').matchAll(COMMENT_IN_SHADER))
          found.push({
            file,
            line: lineAt(text, opening + match.index),
            message: `No comments in a shader string (${RULE}).`,
          });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
  },
};

/**
 * @param {(file: string) => boolean} applies
 * @param {RegExp} comment
 * @param {string} what
 * @returns {Kind}
 */
const byPattern = (applies, comment, what) => ({
  applies,
  find: ({ file, text }) =>
    [...text.matchAll(comment)].map((match) => ({
      file,
      line: lineAt(text, match.index),
      message: `No comments in ${what} (${RULE}).`,
    })),
});

/** @param {string} file */
const ownLinkFile = (file) =>
  file.startsWith('native/link/') && !file.startsWith('native/link/vendor/');

/** @type {Kind[]} */
const KINDS = [
  code,
  sheet,
  shader,
  byPattern(
    (file) => file.startsWith('src/') && file.endsWith('.html'),
    /<!--/g,
    'a page',
  ),
  byPattern(
    (file) => ownLinkFile(file) && file.endsWith('.cc'),
    /\/\/|\/\*/g,
    'the Link add-on',
  ),
  byPattern(
    (file) => ownLinkFile(file) && file.endsWith('.gyp'),
    /^\s*#/gm,
    'the Link add-on',
  ),
];

/** @param {string} file */
export const isChecked = (file) => KINDS.some((kind) => kind.applies(file));

/**
 * @param {Source[]} sources
 * @returns {Promise<Finding[]>}
 */
export async function findComments(sources) {
  /** @type {Finding[]} */
  const found = [];
  for (const source of sources)
    for (const kind of KINDS)
      if (kind.applies(source.file)) found.push(...(await kind.find(source)));
  return found;
}

/** @param {string[]} args */
const git = (args) =>
  execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });

/** @param {string} list */
const names = (list) => list.split('\0').filter(Boolean).filter(isChecked);

/** @returns {Source[]} */
export const trackedSources = () =>
  names(git(['ls-files', '-z'])).map((file) => ({
    file,
    text: readFileSync(path.join(ROOT, file), 'utf8'),
  }));

/** @returns {Source[]} */
export const stagedSources = () =>
  names(
    git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']),
  ).map((file) => ({ file, text: git(['show', `:${file}`]) }));

/** @param {Finding[]} found */
export const listed = (found) =>
  found.map(({ file, line, message }) => `${file}:${String(line)} ${message}`);
