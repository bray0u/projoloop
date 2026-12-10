import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import {
  domainBoundary,
  noComments,
  noTaskComments,
  oneCtrlRead,
} from './eslint.config.js';

async function lint(code: string, filePath: string): Promise<string[]> {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
      domainBoundary,
      noTaskComments,
      noComments,
      oneCtrlRead,
    ],
  });
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

describe('domain boundary lint rule', () => {
  it.each([
    "import { app } from 'electron';",
    "import { useState } from 'react';",
    "import { createRoot } from 'react-dom/client';",
    "import { startUrl } from '../main/start-url';",
    "import { App } from '../renderer/App';",
    "import { createApi } from '../preload/api';",
    "import { detectWebGpu } from '../runtime/webgpu-capability';",
  ])('rejects %s inside src/domain', async (code) => {
    expect(await lint(code, 'src/domain/example.ts')).toEqual([
      'no-restricted-imports',
    ]);
  });

  it('allows domain to import zod and other domain files', async () => {
    const code = "import { z } from 'zod';\nimport { a } from './other';";
    expect(await lint(code, 'src/domain/example.ts')).toEqual([]);
  });

  it.each([
    "import { useState } from 'react';",
    "import { App } from '../renderer/App';",
    "import { shader } from '../../runtime/shaders';",
  ])('rejects %s inside src/effects', async (code) => {
    expect(await lint(code, 'src/effects/color/example.ts')).toEqual([
      'no-restricted-imports',
    ]);
  });

  it('allows an effect file to import zod, the format, and the domain', async () => {
    const code =
      "import { z } from 'zod';\nimport { plainEffect } from '../format';\nimport { UNIT_RANGE } from '../../domain/values';";
    expect(await lint(code, 'src/effects/color/example.ts')).toEqual([]);
  });

  it('allows domain to import the effects', async () => {
    const code = "import { EFFECTS } from '../effects';";
    expect(await lint(code, 'src/domain/example.ts')).toEqual([]);
  });

  it('leaves the other folders free to import Electron and domain', async () => {
    const code =
      "import { app } from 'electron';\nimport { a } from '../domain/a';";
    expect(await lint(code, 'src/main/example.ts')).toEqual([]);
  });
});

describe('no task comments lint rule', () => {
  it.each([
    '// Task 157: the pyramid.\nexport const a = 1;',
    '/** Soft (tasks 156 and 157). */\nexport const a = 1;',
    'export const a = 1; // see task 101',
    '/**\n * The pyramid (task\n * 157).\n */\nexport const a = 1;',
    '// The pyramid (task\n// 157).\nexport const a = 1;',
  ])('rejects %s in a cleaned folder', async (code) => {
    expect(await lint(code, 'vite.example.config.ts')).toEqual([
      'projoloop/no-task-comments',
    ]);
  });

  it('allows a comment that names no task', async () => {
    const code = '// Weight (700); at least one pixel.\nexport const a = 1;';
    expect(await lint(code, 'vite.example.config.ts')).toEqual([]);
  });

  it.each(['playwright.example.config.ts', 'vite.example.config.ts'])(
    'rejects a task number in %s too',
    async (filePath) => {
      const code = '// Task 157: the pyramid.\nexport const a = 1;';
      expect(await lint(code, filePath)).toEqual([
        'projoloop/no-task-comments',
      ]);
    },
  );
});

describe('no comments lint rule', () => {
  it.each([
    '// Weight (700); at least one pixel.\nexport const a = 1;',
    '/** The weight. */\nexport const a = 1;',
    'export const a = 1; // in pixels',
    '/* a block */\nexport const a = 1;',
  ])('rejects %s in a swept folder', async (code) => {
    expect(await lint(code, 'src/domain/example.ts')).toEqual([
      'projoloop/no-comments',
    ]);
  });

  it('reports each comment', async () => {
    const code = '// One.\nexport const a = 1;\n\n// Two.\nexport const b = 2;';
    expect(await lint(code, 'src/domain/example.test.ts')).toEqual([
      'projoloop/no-comments',
      'projoloop/no-comments',
    ]);
  });

  it.each([
    "// eslint-disable-next-line no-restricted-imports -- the one bridge\nimport { app } from 'electron';",
    '// @ts-expect-error the fake has no such field\nexport const a: number = 1;',
    '// prettier-ignore\nexport const a = [1,\n  2];',
    '// @vitest-environment happy-dom\nexport const a = 1;',
    'export const a = /* wgsl */ `fn main() {}`;',
    '/// <reference types="vite/types/importMeta.d.ts" />\nexport const a = 1;',
  ])('allows the tool directive %s', async (code) => {
    expect(await lint(code, 'src/domain/example.ts')).toEqual([]);
  });

  it.each([
    '/** @param {string} name */\nexport function a(name) { return name; }',
    '/**\n * @param {string} name\n * @param {number} [count]\n * @returns {string}\n */\nexport function a(name, count) { return name + String(count); }',
    'export const a = /** @type {number} */ (JSON.parse("1"));',
    '/**\n * @typedef {{\n *   name: string;\n *   count: number;\n * }} Item\n */\nexport const a = 1;',
    '/** @param {string} dir @returns {string[]} */\nexport function a(dir) { return [dir]; }',
    '/** @type {const} */\nexport const a = 1;',
  ])('allows a JSDoc block of type tags only: %s', async (code) => {
    expect(await lint(code, 'scripts/example.mjs')).toEqual([]);
  });

  it.each([
    '/** @param {string} name The name. */\nexport function a(name) { return name; }',
    '/**\n * Reads the file.\n * @param {string} name\n */\nexport function a(name) { return name; }',
    '/** @returns {number} The exit code. */\nexport function a() { return 0; }',
    '/** @see the guide */\nexport const a = 1;',
  ])('rejects words beside type tags: %s', async (code) => {
    expect(await lint(code, 'scripts/example.mjs')).toEqual([
      'projoloop/no-comments',
    ]);
  });

  it.each([
    '// eslint-disable-next-line projoloop/no-comments -- a note follows\n// A note.\nexport const a = 1;',
    '// eslint-disable-next-line no-console, projoloop/no-task-comments\nexport const a = 1;',
    '// eslint-disable-next-line\nexport const a = 1;',
    '// eslint-disable-next-line -- every rule\nexport const a = 1;',
  ])('rejects a disable of no rule or of a comment rule: %s', async (code) => {
    expect(await lint(code, 'src/domain/example.ts')).toContain(
      'projoloop/no-comments',
    );
  });

  it('allows an enable with no rule list', async () => {
    const code =
      "/* eslint-disable no-restricted-imports -- the one bridge */\nimport { app } from 'electron';\n/* eslint-enable */\nexport const a = app;";
    expect(await lint(code, 'src/domain/example.ts')).toEqual([]);
  });

  it.each([
    'export const a = /* wgsl: linear light */ `fn main() {}`;',
    '/// The weight.\nexport const a = 1;',
  ])('rejects words dressed as a tool directive: %s', async (code) => {
    expect(await lint(code, 'src/domain/example.ts')).toEqual([
      'projoloop/no-comments',
    ]);
  });

  it.each([
    'src/masks/drawn/example.ts',
    'src/effects/color/example.ts',
    'src/main/example.ts',
    'src/runtime/example.ts',
    'src/renderer/example.ts',
    'src/preload/example.ts',
    'src/remote/example.ts',
    'src/web/example.ts',
    'src/example.ts',
    'e2e/example.spec.ts',
    'scripts/example.ts',
    'scripts/kit-boards/example.mjs',
  ])('rejects a comment in the swept folder of %s', async (filePath) => {
    const code = '// Weight (700); at least one pixel.\nexport const a = 1;';
    expect(await lint(code, filePath)).toEqual(['projoloop/no-comments']);
  });

  it('leaves the root config files, not swept yet, alone', async () => {
    const code = '// Weight (700); at least one pixel.\nexport const a = 1;';
    expect(await lint(code, 'vite.example.config.ts')).toEqual([]);
  });
});

describe('one Ctrl read lint rule', () => {
  it.each([
    'export const a = (event: KeyboardEvent) => event.ctrlKey;',
    'export const a = (event: KeyboardEvent) => event.metaKey;',
  ])('rejects %s in the interface', async (code) => {
    expect(await lint(code, 'src/renderer/scene/example.ts')).toEqual([
      'no-restricted-syntax',
    ]);
  });

  it.each([
    'src/renderer/ui/binds.ts',
    'src/renderer/controls/example.ts',
    'src/renderer/scene/example.test.ts',
    'src/main/example.ts',
  ])('allows the read in %s', async (filePath) => {
    const code = 'export const a = (event: KeyboardEvent) => event.ctrlKey;';
    expect(await lint(code, filePath)).toEqual([]);
  });

  it('allows a type that names the keys, and the other modifiers', async () => {
    const code =
      'export const a = (event: { ctrlKey: boolean; altKey: boolean }) => event.altKey;';
    expect(await lint(code, 'src/renderer/scene/example.ts')).toEqual([]);
  });
});
