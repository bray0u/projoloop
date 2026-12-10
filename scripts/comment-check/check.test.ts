import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  HOOK,
  answerHook,
  check,
  editedSource,
  hookAnswer,
  hookInstalled,
  hooksFolder,
  install,
  report,
} from './check.mjs';
import { ROOT } from './comments.mjs';

const inRoot = (file: string) => path.join(ROOT, ...file.split('/'));

describe('the pre-commit hook', () => {
  let folder = '';
  afterEach(() => {
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  it('is written once, and again over its own copy', () => {
    folder = mkdtempSync(path.join(os.tmpdir(), 'hooks-'));
    expect(install(folder)).toBeUndefined();
    expect(install(folder)).toBeUndefined();
    expect(readFileSync(path.join(folder, 'pre-commit'), 'utf8')).toBe(HOOK);
    expect(hookInstalled(folder)).toBe(true);
  });

  it('never overwrites another pre-commit hook', () => {
    folder = mkdtempSync(path.join(os.tmpdir(), 'hooks-'));
    writeFileSync(path.join(folder, 'pre-commit'), '#!/bin/sh\nexit 0\n');
    expect(install(folder)).toContain('not overwritten');
    expect(readFileSync(path.join(folder, 'pre-commit'), 'utf8')).toBe(
      '#!/bin/sh\nexit 0\n',
    );
    expect(hookInstalled(folder)).toBe(false);
  });

  it('is installed in this clone (node scripts/comment-check/check.mjs --install)', () => {
    expect(hookInstalled(hooksFolder())).toBe(true);
  });
});

describe('the text an edit would leave', () => {
  const read = (text: string) => () => text;

  it('is the content of a Write', () => {
    const input = {
      tool_name: 'Write',
      tool_input: { file_path: inRoot('src/domain/a.ts'), content: 'x' },
    };
    expect(editedSource(input, read(''))).toEqual({
      file: 'src/domain/a.ts',
      text: 'x',
    });
  });

  it('is the file with the first match replaced, or every match', () => {
    const edit = (replaceAll: boolean) => ({
      tool_name: 'Edit',
      tool_input: {
        file_path: inRoot('src/domain/a.ts'),
        old_string: 'a',
        new_string: '$&b',
        replace_all: replaceAll,
      },
    });
    expect(editedSource(edit(false), read('a a'))?.text).toBe('$&b a');
    expect(editedSource(edit(true), read('a a'))?.text).toBe('$&b $&b');
  });

  it.each([
    [
      'a file outside the project',
      {
        tool_name: 'Write',
        tool_input: { file_path: path.join(ROOT, '..', 'a.ts'), content: 'x' },
      },
    ],
    [
      'a text the file does not hold',
      {
        tool_name: 'Edit',
        tool_input: {
          file_path: inRoot('src/a.ts'),
          old_string: 'z',
          new_string: 'y',
        },
      },
    ],
    [
      'another tool',
      { tool_name: 'Read', tool_input: { file_path: inRoot('src/a.ts') } },
    ],
    ['no input', null],
  ])('is nothing for %s', (_, input) => {
    expect(editedSource(input, read('a'))).toBeUndefined();
  });

  it('is nothing when the file cannot be read', () => {
    const input = {
      tool_name: 'Edit',
      tool_input: {
        file_path: inRoot('src/a.ts'),
        old_string: 'a',
        new_string: 'b',
      },
    };
    expect(editedSource(input, () => undefined)).toBeUndefined();
  });
});

describe('the edit hook', () => {
  it('says nothing when the edit adds no comment', () => {
    expect(hookAnswer([])).toBeUndefined();
  });

  it('refuses an edit that adds a comment, with its file and line', () => {
    const answer = JSON.parse(
      hookAnswer([{ file: 'src/a.ts', line: 3, message: 'No comments.' }]) ??
        '',
    ) as { hookSpecificOutput: Record<string, string> };
    expect(answer.hookSpecificOutput).toMatchObject({
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
    });
    expect(answer.hookSpecificOutput.permissionDecisionReason).toContain(
      'src/a.ts:3 No comments.',
    );
  });

  it('refuses a Write with a comment, run as Claude runs it, byte order mark and all', () => {
    const input =
      String.fromCharCode(0xfeff) +
      JSON.stringify({
        tool_name: 'Write',
        tool_input: {
          file_path: inRoot('src/domain/zz-hook-example.ts'),
          content: 'export const a = 1;\n// A note.\n',
        },
      });
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, 'scripts/comment-check/check.mjs'), '--hook'],
      { input, encoding: 'utf8' },
    );
    expect(out).toContain('"permissionDecision":"deny"');
    expect(out).toContain('src/domain/zz-hook-example.ts:2');
  });
});

describe('the answer to an edit', () => {
  const write = (content: string) =>
    JSON.stringify({
      tool_name: 'Write',
      tool_input: { file_path: inRoot('src/domain/zz-example.ts'), content },
    });
  const nothing = () => undefined;

  it('refuses a Write that adds a comment', async () => {
    expect(
      await answerHook(write('export const a = 1;\n// A note.\n'), nothing),
    ).toContain('src/domain/zz-example.ts:2');
  });

  it('lets a Write without a comment through', async () => {
    expect(
      await answerHook(write('export const a = 1;\n'), nothing),
    ).toBeUndefined();
  });

  it('lets anything it cannot read through', async () => {
    expect(await answerHook('not json', nothing)).toBeUndefined();
  });
});

describe('the commit check report', () => {
  it('says nothing when no comment is found', () => {
    expect(report([])).toEqual([]);
  });

  it('heads the findings with the rule', () => {
    expect(
      report([{ file: 'src/a.ts', line: 2, message: 'No comments.' }]),
    ).toEqual([
      'Comments found, and the code holds none (AGENTS.md, Comments):',
      'src/a.ts:2 No comments.',
    ]);
  });
});

describe('the commit check', () => {
  it('passes with no comment, and fails naming each one', async () => {
    const lines: string[] = [];
    const error = (line: string) => lines.push(line);
    expect(
      await check([{ file: 'src/a.ts', text: 'export const a = 1;\n' }], error),
    ).toBe(0);
    expect(lines).toEqual([]);
    expect(
      await check([{ file: 'src/a.ts', text: '// A note.\n' }], error),
    ).toBe(1);
    expect(lines[1]).toMatch(/^src\/a\.ts:1 /);
  });
});
