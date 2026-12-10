import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import {
  onlyIn,
  pairs,
  queryable,
  recorderMix,
  rulesOf,
  sheetFiles,
  wholeSheet,
  withNewClasses,
} from './compare.mjs';

describe('the style compare: the sheets', () => {
  it('reads the files in the order the index sets, style files only', () => {
    const disk: Record<string, string> = {
      'index.css':
        "@import '../fonts.css';\n@import './b.css';\n@import './kit/a.css';",
      'b.css': '.b {}',
      'kit/a.css': '.a {}',
    };
    expect(sheetFiles((file) => disk[file] ?? '')).toEqual([
      { file: 'b.css', css: '.b {}' },
      { file: 'kit/a.css', css: '.a {}' },
    ]);
  });

  it('gives each pointer state a class twin, in the files’ order', () => {
    expect(
      wholeSheet([
        { file: 'a.css', css: '/* a { */ .a:hover { color: red; }' },
        { file: 'b.css', css: '.b { top: 0; }' },
      ]),
    ).toBe('.a:hover,.a.is-hover{color: red}\n.b{top: 0}');
  });

  it('makes a selector a query can take', () => {
    expect(queryable('.a:hover > .b::before')).toBe('.a.is-hover > .b');
    expect(queryable('.a:focus-visible::-webkit-slider-thumb')).toBe(
      '.a.is-focus',
    );
    expect(queryable('.a:active::part(x)')).toBe('.a.is-active');
  });
});

describe('the style compare: what changed', () => {
  const before = [
    {
      file: 'a.css',
      css: '.a, .b { color: red; } @media (max-width: 9px) { .c { top: 0 } }',
    },
    { file: 'b.css', css: '@keyframes k { from { top: 0 } } .d { top: 1px }' },
  ];

  it('finds nothing between a sheet and itself', () => {
    expect(onlyIn(rulesOf(before), rulesOf(before))).toEqual([]);
  });

  it('finds a changed value, a moved rule and a changed media query', () => {
    const after = [
      {
        file: 'a.css',
        css: '.a { color: red; } .b { color: blue; } @media (max-width: 8px) { .c { top: 0 } }',
      },
      { file: 'c.css', css: '.d { top: 1px }' },
    ];
    expect(onlyIn(rulesOf(before), rulesOf(after))).toEqual([
      { file: 'a.css', selector: '.b' },
      { file: 'a.css', selector: '.c' },
      { file: 'b.css', selector: '.d' },
    ]);
    expect(onlyIn(rulesOf(after), rulesOf(before))).toEqual([
      { file: 'a.css', selector: '.b' },
      { file: 'a.css', selector: '.c' },
      { file: 'c.css', selector: '.d' },
    ]);
  });

  it('leaves keyframes out', () => {
    expect([...rulesOf(before).values()].map((rule) => rule.selector)).toEqual([
      '.a',
      '.b',
      '.c',
      '.d',
    ]);
  });
});

describe('the style compare: the states', () => {
  const old = [
    {
      file: 'a.test.tsx',
      states: {
        'one::0': 'h1',
        'one::1': 'h2',
        'two::0': 'h1',
        'gone::0': 'h2',
      },
      markup: { h1: '<p>1</p>', h2: '<p>2</p>' },
    },
    { file: 'gone.test.tsx', states: { 'x::0': 'h1' }, markup: { h1: '<p>' } },
  ];
  const now = [
    {
      file: 'a.test.tsx',
      states: { 'one::0': 'n1', 'one::1': 'n2', 'two::0': 'n1' },
      markup: { n1: '<p class="a">1</p>', n2: '<p>2</p>' },
    },
  ];

  it('pairs each state by its test and step, one per pair of markups', () => {
    expect(pairs(old, now).pairs).toEqual([
      {
        key: 'a.test.tsx :: one::0',
        old: '<p>1</p>',
        now: '<p class="a">1</p>',
      },
      { key: 'a.test.tsx :: one::1', old: '<p>2</p>', now: '<p>2</p>' },
    ]);
  });

  it('names a state the new recording lacks', () => {
    expect(pairs(old, now).missing).toEqual([
      'a.test.tsx :: gone::0',
      'gone.test.tsx :: x::0',
    ]);
  });

  it('takes two recordings of one recorder, an unnamed one counting as 1', () => {
    expect(recorderMix(old, now)).toBeUndefined();
    const two = <T extends object>(list: T[]) =>
      list.map((recording) => ({ ...recording, recorder: 2 }));
    expect(recorderMix(two(old), two(now))).toBeUndefined();
  });

  it('refuses recordings of two recorders, and says how to record the old commit', () => {
    const now2 = now.map((recording) => ({ ...recording, recorder: 2 }));
    expect(recorderMix(old, now2)).toBe(
      "The recordings come from different recorders (old: 1, new: 2). Record the old commit again with today's scripts/style-compare/record.ts copied over its own.",
    );
    expect(recorderMix([...now2, ...old], now2)).toBe(
      "The recordings come from different recorders (old: 1, 2, new: 2). Record the old commit again with today's scripts/style-compare/record.ts copied over its own.",
    );
  });
});

describe('the style compare: a change of classes', () => {
  const page = new Window().document as unknown as Document;

  it('gives the old markup the new recording’s classes, and nothing else', () => {
    expect(
      withNewClasses(
        '<div class="a"><p style="width: 10%">one</p><b class="gone"></b></div>',
        '<div class="a tray"><p style="width: 55%" class="new">two</p><b></b></div>',
        page,
      ),
    ).toBe(
      '<div class="a tray"><p style="width: 10%" class="new">one</p><b></b></div>',
    );
  });

  it('gives nothing when the two trees differ', () => {
    expect(
      withNewClasses('<div><p></p></div>', '<div><b></b></div>', page),
    ).toBe(undefined);
    expect(withNewClasses('<div></div>', '<div><b></b></div>', page)).toBe(
      undefined,
    );
  });
});
