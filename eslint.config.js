import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const outsideDomain = ['main', 'preload', 'renderer', 'runtime', 'remote'];

/**
 * `src/domain/` is the pure model: no Electron, React, DOM, or WebGPU code,
 * and no imports from the other source folders (see CODING_GUIDE.md).
 * DOM and WebGPU types are kept out by `tsconfig.domain.json`.
 *
 * @type {import('eslint').Linter.Config}
 */
export const domainBoundary = {
  files: ['src/domain/**', 'src/effects/**'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: ['electron', 'react', 'react-dom'].map((name) => ({
          name,
          message: 'src/domain/ stays pure: no Electron or React.',
        })),
        patterns: [
          {
            group: ['electron/*', 'react/*', 'react-dom/*'],
            message: 'src/domain/ stays pure: no Electron or React.',
          },
          {
            group: outsideDomain.map((folder) => `**/${folder}/**`),
            message: 'src/domain/ never imports the other source folders.',
          },
        ],
      },
    ],
  },
};

// A number on the next line of a block comment, or a line comment ending on
// "task" (its number on the next line comment).
const TASK = /\btasks?(?:[\s*]+\d{3}\b|\s*$)/i;

const TOOL_DIRECTIVE =
  /^\s*(eslint-disable(-next-line|-line)?\s+(?!.*\bprojoloop\/no-(task-)?comments\b)[@a-z]|(eslint-enable|@ts-expect-error|@ts-ignore|@ts-nocheck|prettier-ignore|@vitest-environment)\b)|^\s*wgsl\s*$|^\/\s*<reference\b/;

const A_TYPE = 'TYPE';

const TYPE_TAGS =
  /^(\s*@(type|param|arg|argument|returns?|typedef|template|property|prop|satisfies|callback|this|enum|overload)\b\s*(TYPE)?\s*(\[[^\]]*\]|[A-Za-z_$][\w$.]*)?)+\s*$/;

/** @param {string} value */
function typeTagsOnly(value) {
  if (!value.startsWith('*')) return false;
  let text = value.slice(1);
  for (let before = ''; before !== text;) {
    before = text;
    text = text.replace(/\{[^{}]*\}/g, A_TYPE);
  }
  const lines = text
    .split('\n')
    .map((line) => line.replace(/^\s*\*?/, '').trim())
    .filter(Boolean);
  return lines.length > 0 && TYPE_TAGS.test(lines.join(' '));
}

/**
 * @param {string} messageId
 * @param {string} message
 * @param {(value: string) => boolean} refused
 * @returns {import('eslint').Rule.RuleModule}
 */
const commentRule = (messageId, message, refused) => ({
  meta: { type: 'suggestion', schema: [], messages: { [messageId]: message } },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments())
          if (refused(comment.value))
            context.report({ loc: comment.loc, messageId });
      },
    };
  },
});

const projoloop = {
  rules: {
    'no-task-comments': commentRule(
      'task',
      'No task numbers in comments: git log and git blame find the task.',
      (value) => TASK.test(value),
    ),
    'no-comments': commentRule(
      'comment',
      'No comments: a test, a check, a type or a name holds the fact, else a doc (AGENTS.md, Comments).',
      (value) => !TOOL_DIRECTIVE.test(value) && !typeTagsOnly(value),
    ),
  },
};

/** @type {import('eslint').Linter.Config} */
export const noTaskComments = {
  plugins: { projoloop },
  rules: { 'projoloop/no-task-comments': 'error' },
};

/**
 * Every folder of code but the root config files.
 *
 * @type {import('eslint').Linter.Config}
 */
export const noComments = {
  files: ['src/**', 'e2e/**', 'scripts/**'],
  plugins: { projoloop },
  rules: {
    'projoloop/no-comments': 'error',
    'no-empty': ['error', { allowEmptyCatch: true }],
  },
};

/**
 * Ctrl is read in one place, so Cmd counts everywhere
 * (docs/ui-ux/foundations/binds.md). `controls/` carries the keys as data.
 *
 * @type {import('eslint').Linter.Config}
 */
export const oneCtrlRead = {
  files: ['src/renderer/**'],
  ignores: [
    'src/renderer/ui/binds.ts',
    'src/renderer/controls/**',
    '**/*.test.ts',
    '**/*.test.tsx',
  ],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'MemberExpression[property.name=/^(ctrlKey|metaKey)$/]',
        message: 'Read Ctrl with ctrlHeld (ui/binds.ts): Cmd counts too.',
      },
    ],
  },
};

const KIT_KEY_FILES = [
  'src/renderer/ui/Select.tsx',
  'src/renderer/ui/PopList.tsx',
  'src/renderer/ui/roving.ts',
  'src/renderer/ui/Dialog.tsx',
  'src/renderer/ui/ValueField.tsx',
  'src/renderer/ui/CardPicker.tsx',
  'src/renderer/ui/two-click.ts',
  'src/renderer/ui/list-box.ts',
  'src/renderer/ui/Tooltip.tsx',
  'src/renderer/ui/ColumnBorder.tsx',
];

/** @type {import('eslint').Linter.Config} */
export const keysFromTheList = {
  files: ['src/renderer/**'],
  ignores: [
    'src/renderer/ui/binds.ts',
    'src/renderer/controls/**',
    ...KIT_KEY_FILES,
    '**/*.test.ts',
    '**/*.test.tsx',
  ],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'MemberExpression[property.name=/^(ctrlKey|metaKey)$/]',
        message: 'Read Ctrl with ctrlHeld (ui/binds.ts): Cmd counts too.',
      },
      {
        selector:
          'MemberExpression[property.name=/^(altKey|shiftKey)$/], MemberExpression[object.name="event"][property.name=/^(key|code)$/], MemberExpression[object.expression.name="event"][property.name=/^(key|code)$/], CallExpression[callee.name="ctrlHeld"]',
        message:
          'Read keys through the keys list (domain/app-keys.ts): pressed, pressedIn or heldFor in ui/binds.ts.',
      },
    ],
  },
};

/** @type {import('eslint').Linter.Config} */
export const workletOffMainThread = {
  files: ['src/renderer/**'],
  ignores: [
    'src/renderer/main.tsx',
    'src/renderer/audio/analysis-worklet.test.ts',
  ],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['**/analysis-worklet', '**/analysis-worklet.*'],
            message:
              'The analysis worklet runs on the audio thread only: main.tsx loads it by URL (?worker&url). Shared names go in audio/analysis.ts.',
          },
        ],
      },
    ],
  },
};

/** @type {import('eslint').Linter.Config} */
export const pureControlsEngine = {
  files: ['src/renderer/controls/engine.ts'],
  rules: {
    '@typescript-eslint/no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex:
              '^(?!\\.\\./\\.\\./domain/)|^\\.\\./\\.\\./domain/(.*-edits|edits|project-store)$',
            allowTypeImports: true,
            message:
              'The binding engine is pure state: values from src/domain only, and nothing that edits the project or enters Undo.',
          },
        ],
      },
    ],
    'no-restricted-globals': [
      'error',
      ...[
        'setTimeout',
        'setInterval',
        'requestAnimationFrame',
        'navigator',
        'performance',
      ].map((name) => ({
        name,
        message:
          'The binding engine has no devices and no timers: the controls runtime feeds it events and ticks.',
      })),
    ],
  },
};

/** @type {import('eslint').Linter.Config} */
export const kitBoardsWindowStartsAtOnce = {
  files: ['scripts/kit-boards/window.mjs'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector:
          'AwaitExpression:not(:function AwaitExpression), ForOfStatement[await=true]:not(:function ForOfStatement)',
        message:
          'No top-level await: Playwright holds the app’s start until this file has run.',
      },
    ],
  },
};

/** @type {import('eslint').Linter.Config[]} */
export const scriptGlobals = [
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly' } },
  },
  {
    files: [
      'scripts/design-system/check.mjs',
      'scripts/kit-boards/build.mjs',
      'scripts/look.mjs',
      'scripts/make-icon.mjs',
      'scripts/style-compare/compare.mjs',
    ],
    languageOptions: {
      globals: {
        document: 'readonly',
        getComputedStyle: 'readonly',
        SVGElement: 'readonly',
        Image: 'readonly',
        btoa: 'readonly',
      },
    },
  },
];

export const ignoredPaths = [
  'dist/',
  'coverage/',
  'playwright-report/',
  // Published byte for byte (scripts/design-system/build.mjs).
  'scripts/design-system/project/',
];

export default defineConfig(
  { ignores: ignoredPaths },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
  },
  domainBoundary,
  noTaskComments,
  noComments,
  oneCtrlRead,
  keysFromTheList,
  workletOffMainThread,
  pureControlsEngine,
  kitBoardsWindowStartsAtOnce,
  scriptGlobals,
  {
    // Tests pick known items out of fixtures.
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  prettier,
);
