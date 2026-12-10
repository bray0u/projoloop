import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ROOT,
  findComments,
  isChecked,
  listed,
  trackedSources,
} from './comments.mjs';

const linesIn = async (file: string, text: string) =>
  (await findComments([{ file, text }])).map(({ line }) => line);

describe('comments in code', () => {
  it('finds a comment in a swept folder, on its line', async () => {
    expect(
      await linesIn('src/domain/example.ts', 'export const a = 1;\n// A note.'),
    ).toEqual([2]);
  });

  it.each([
    '// eslint-disable-next-line projoloop/no-comments -- x\n// A note.\nexport const a = 1;',
    '/* eslint-disable projoloop/no-comments */\n// A note.\nexport const a = 1;',
    '/* eslint-disable */\n// A note.\nexport const a = 1;',
  ])('finds the note past any disable: %s', async (text) => {
    expect(await linesIn('src/domain/example.ts', text)).toContain(2);
  });

  it('finds a disable of the comment rule on its own line', async () => {
    const text =
      'export const a = 1; // eslint-disable-line projoloop/no-comments -- A note.';
    expect(await linesIn('src/domain/example.ts', text)).toEqual([1]);
  });

  it('keeps a disable that names its rule, with its reason', async () => {
    const text =
      "// eslint-disable-next-line no-restricted-imports -- the one bridge\nimport { app } from 'electron';\nexport const a = app;";
    expect(await linesIn('src/main/example.ts', text)).toEqual([]);
  });

  it('leaves a root config file and the published design system alone', async () => {
    const text = '// A note.\nexport const a = 1;';
    expect(await linesIn('vite.example.config.ts', text)).toEqual([]);
    expect(
      await linesIn('scripts/design-system/project/example.js', text),
    ).toEqual([]);
  });

  it('finds a task number in a root config file', async () => {
    expect(
      await linesIn(
        'vite.example.config.ts',
        '// Task 157.\nexport const a = 1;',
      ),
    ).toEqual([1]);
  });
});

describe('comments in style sheets', () => {
  it.each([
    'src/renderer/styles/views/example.css',
    'src/web/example.css',
    'scripts/kit-boards/example.css',
  ])('finds a comment in %s', async (file) => {
    expect(await linesIn(file, 'a { color: red; }\n/* A note. */')).toEqual([
      2,
    ]);
  });

  it.each([
    '/* stylelint-disable-next-line comment-pattern -- x */\n/* A note. */',
    '/* stylelint-disable */\n/* A note. */',
  ])('finds the note past any disable: %s', async (text) => {
    expect(await linesIn('src/web/example.css', text)).toContain(2);
  });

  it.each([
    '/* stylelint-disable */\na { color: red; }',
    '/* stylelint-disable -- every rule */\na { color: red; }',
    '/* stylelint-disable-line comment-pattern */\na { color: red; }',
  ])('finds a disable of no rule or of the comment rule: %s', async (text) => {
    expect(await linesIn('src/web/example.css', text)).toEqual([1]);
  });

  it('keeps a disable that names its rules, and an enable', async () => {
    const text =
      '/* stylelint-disable color-no-hex -- a picture */\na { color: #fff; }\n/* stylelint-enable color-no-hex */';
    expect(await linesIn('src/web/example.css', text)).toEqual([]);
  });

  it('leaves the published design system alone', async () => {
    expect(
      await linesIn(
        'scripts/design-system/project/example.css',
        '/* A note. */',
      ),
    ).toEqual([]);
  });
});

describe('comments in shader strings', () => {
  it('finds a // or /* */ inside a template string, on its line, not a URL or code outside it', async () => {
    const text = [
      'const a = `fn f() {} // one`;',
      'const b = `/* two */ ${a}',
      '// three`;',
      'const c = `https://example.com`;',
      'export const d = [a, b, c];',
    ].join('\n');
    const found = await findComments([
      { file: 'src/effects/example.ts', text },
    ]);
    expect(
      found
        .filter(({ message }) => message.includes('shader'))
        .map(({ line }) => line),
    ).toEqual([1, 2, 3]);
  });

  it('leaves the GLSL strings of src/domain and the tests alone', async () => {
    const text = 'export const a = `void main() {} // GLSL`;';
    expect(await linesIn('src/domain/example.ts', text)).toEqual([]);
    expect(await linesIn('src/effects/example.test.ts', text)).toEqual([]);
  });
});

describe('comments in the other own files', () => {
  it.each([
    ['src/renderer/example.html', '<p></p>\n<!-- A note. -->'],
    ['native/link/example.cc', 'int a;\n// A note.'],
    ['native/link/example.cc', 'int a;\n/* A note. */'],
    ['native/link/binding.gyp', "{\n  # A note.\n  'a': 1 }"],
  ])('finds the comment in %s', async (file, text) => {
    expect(await linesIn(file, text)).toEqual([2]);
  });

  it('leaves the vendored code alone', async () => {
    expect(
      await linesIn('native/link/vendor/example.cc', '// A note.'),
    ).toEqual([]);
    expect(isChecked('native/link/vendor/example.cc')).toBe(false);
  });
});

describe('the whole tree', () => {
  it('names each finding by file and line', () => {
    expect(
      listed([{ file: 'src/a.ts', line: 3, message: 'No comments.' }]),
    ).toEqual(['src/a.ts:3 No comments.']);
  });

  it('holds no comment in any tracked file, whatever its disables', async () => {
    const sources = trackedSources();
    expect(sources.map(({ file }) => file)).toEqual(
      expect.arrayContaining([
        'src/renderer/index.html',
        'native/link/link.cc',
        'native/link/binding.gyp',
        'src/web/page.css',
        'src/effects/blend-wgsl.ts',
      ]),
    );
    expect(listed(await findComments(sources))).toEqual([]);
  }, 120_000);

  it('leaves ESLint no suppressions file to hide comments in', () => {
    expect(existsSync(path.join(ROOT, 'eslint-suppressions.json'))).toBe(false);
  });
});
