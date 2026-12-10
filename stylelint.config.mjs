// The style lint: what a view sheet may not do. Rules for agents and people
// are in docs/ui-ux/foundations/interface-rules.md.
import { kitLook, ownClasses, ownTags } from './scripts/style-lint/allowed.mjs';
import plugin from './scripts/style-lint/plugin.mjs';

/** Spacing off the scale: 4 px and more must be a token. 1 to 3 px stay (lines, nudges). */
const RAW_SPACE = /(^|[\s(,-])([4-9]|\d{2,})(\.\d+)?px/;

/**
 * State words: any view sheet may style one, under a class of its own
 * (`.clip.selected`), never alone.
 */
const STATES = [
  'on',
  'off',
  'lit',
  'selected',
  'dragging',
  'drop-before',
  'drop-after',
  'warn',
  'ok',
  'live',
  'failed',
  'invalid',
  'folded',
  'played',
  'problem',
];

/** The Scene view is written in three sheets: a class of one is theirs all. */
const VIEWS = {
  'layers.css': 'scene',
  'prepare.css': 'scene',
  'scene-view.css': 'scene',
};

export const sheets = {
  include: ['src/**/*.css', 'scripts/**/*.css'],
  exclude: ['scripts/design-system/project/**'],
};

/** @type {[string, { message: string }]} */
export const commentPattern = [
  '^\\s*stylelint-(enable|disable(-next-line|-line)?\\s+(?!.*\\bcomment-pattern\\b)[a-z@])',
  {
    message:
      'No comments: only a stylelint-disable that names its rules, with its reason (AGENTS.md, Comments).',
  },
];

/** @type {import('stylelint').Config} */
export default {
  plugins: plugin,
  reportDescriptionlessDisables: true,
  rules: {
    'no-duplicate-selectors': true,
    'comment-pattern': commentPattern,
  },
  overrides: [
    {
      files: ['src/renderer/styles/**/*.css'],
      rules: {
        'property-disallowed-list': ['/^transition/', '/^animation/'],
        'at-rule-disallowed-list': ['keyframes'],
      },
    },
    {
      files: ['src/renderer/styles/views/*.css'],
      rules: {
        'projoloop/own-tags': [true, { states: STATES, allow: ownTags }],
        'projoloop/kit-look': [true, { states: STATES, allow: kitLook }],
        'projoloop/own-classes': [
          true,
          { states: STATES, allow: ownClasses, views: VIEWS },
        ],
        'declaration-property-value-disallowed-list': {
          '/^(margin|padding|gap|row-gap|column-gap)/': [RAW_SPACE],
          'font-size': [/\dpx/],
          'border-radius': [RAW_SPACE],
        },
      },
    },
    {
      files: ['src/renderer/styles/views/!(pickers).css'],
      rules: {
        'color-no-hex': true,
        'color-named': 'never',
        'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla'],
      },
    },
  ],
};
