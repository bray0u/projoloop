import { describe, expect, it } from 'vitest';
import { compare, run, tally } from './check.mjs';

describe('the style lint’s known findings', () => {
  it('passes when every sheet has what is known', () => {
    const known = { 'run.css': { 'color-no-hex': 2 } };
    expect(compare({ 'run.css': { 'color-no-hex': 2 } }, known)).toEqual({
      more: [],
      fewer: [],
    });
  });

  it('names a new finding: more of a rule, a new rule, a new sheet', () => {
    const known = { 'run.css': { 'color-no-hex': 2 } };
    const found = {
      'run.css': { 'color-no-hex': 3, 'selector-max-type': 1 },
      'new.css': { 'color-named': 1 },
    };
    expect(compare(found, known)).toEqual({
      more: [
        'new.css: color-named 0 -> 1',
        'run.css: color-no-hex 2 -> 3',
        'run.css: selector-max-type 0 -> 1',
      ],
      fewer: [],
    });
  });

  it('names a fixed finding, so the known count is lowered', () => {
    const known = {
      'run.css': { 'color-no-hex': 2 },
      'map.css': { 'color-named': 1 },
    };
    expect(compare({ 'run.css': { 'color-no-hex': 1 } }, known)).toEqual({
      more: [],
      fewer: ['map.css: color-named 1 -> 0', 'run.css: color-no-hex 2 -> 1'],
    });
  });
});

const lintOf = (counts: Record<string, Record<string, number>>) => () =>
  Promise.resolve({
    counts,
    lines: ['run.css:3 a raw color', 'map.css:9 a bare tag'],
  });

function parts(
  args: string[],
  found: Record<string, Record<string, number>>,
  knownSheets: Record<string, Record<string, number>>,
) {
  const out: string[] = [];
  const errors: string[] = [];
  const written: unknown[] = [];
  return {
    out,
    errors,
    written,
    given: {
      args,
      lint: lintOf(found),
      readKnown: () => ({
        why: { 'color-no-hex': 'left' },
        sheets: knownSheets,
      }),
      writeKnown: (known: unknown) => written.push(known),
      log: (line: string) => out.push(line),
      error: (line: string) => errors.push(line),
    },
  };
}

describe('the style lint’s run', () => {
  const two = { 'run.css': { 'color-no-hex': 2 } };
  const one = { 'run.css': { 'color-no-hex': 1 } };

  it('passes in silence when the findings are the known ones', async () => {
    const { given, out, errors, written } = parts([], two, two);
    expect(await run(given)).toBe(0);
    expect([out, errors, written]).toEqual([[], [], []]);
  });

  it('fails on a new finding and names it, even with --update', async () => {
    for (const args of [[], ['--update']]) {
      const { given, errors, written } = parts(args, two, one);
      expect(await run(given)).toBe(1);
      expect(errors).toContain('  run.css: color-no-hex 1 -> 2');
      expect(written).toEqual([]);
    }
  });

  it('fails on a fixed finding until the count is lowered', async () => {
    const { given, errors, written } = parts([], one, two);
    expect(await run(given)).toBe(1);
    expect(errors).toContain('  run.css: color-no-hex 2 -> 1');
    expect(errors.at(-1)).toContain('--update');
    expect(written).toEqual([]);
  });

  it('lowers the counts with --update and keeps the reasons', async () => {
    const { given, errors, written } = parts(['--update'], one, two);
    expect(await run(given)).toBe(0);
    expect(errors).toEqual([]);
    expect(written).toEqual([{ why: { 'color-no-hex': 'left' }, sheets: one }]);
  });

  it('lists every finding, or one sheet’s, whatever is known', async () => {
    const all = parts(['--list'], two, one);
    expect(await run(all.given)).toBe(0);
    expect(all.out).toEqual(['run.css:3 a raw color', 'map.css:9 a bare tag']);
    const sheet = parts(['--list', 'map.css'], two, one);
    expect(await run(sheet.given)).toBe(0);
    expect(sheet.out).toEqual(['map.css:9 a bare tag']);
    expect(sheet.errors).toEqual([]);
  });
});

describe('the style lint: stylelint’s results', () => {
  it('counts per sheet and rule, and gives one line per finding', () => {
    expect(
      tally([
        {
          source: 'C:/styles/views/run.css',
          warnings: [
            { rule: 'color-no-hex', line: 3, text: 'A hex' },
            { rule: 'color-no-hex', line: 9, text: 'A hex' },
            { rule: 'color-named', line: 12, text: 'A name' },
          ],
        },
        { source: 'C:/styles/views/map.css', warnings: [] },
      ]),
    ).toEqual({
      counts: { 'run.css': { 'color-no-hex': 2, 'color-named': 1 } },
      lines: ['run.css:3 A hex', 'run.css:9 A hex', 'run.css:12 A name'],
    });
  });
});
