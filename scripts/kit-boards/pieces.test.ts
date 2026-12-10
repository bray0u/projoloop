import { describe, expect, it } from 'vitest';
import { createPieces, withClassSwapped } from './pieces.mjs';

describe('the kit pieces', () => {
  it('name each sample no board draws', () => {
    const pieces = createPieces({
      button: '<button>Go</button>',
      field: '<input>',
      'icon-names': '[]',
    });
    pieces.drawn('button');
    expect(pieces.undrawn('icon-names')).toEqual(['field']);
    pieces.drawn('field');
    expect(pieces.undrawn('icon-names')).toEqual([]);
  });

  it('swap a class the sample has, and refuse one it lost', () => {
    expect(
      withClassSwapped(
        '<span class="entry-count">3</span>',
        'entry-count',
        'hint',
      ),
    ).toBe('<span class="hint">3</span>');
    expect(() =>
      withClassSwapped('<span class="count">3</span>', 'entry-count', 'hint'),
    ).toThrow('The sample has no class="entry-count" to swap.');
  });
});

describe('a drawn sample', () => {
  it('turns each inline style into one shared class rule', () => {
    const pieces = createPieces({
      two: '<div style="width: 10px;"><b class="x" style="width: 10px">a</b><i style="gap:2px">b</i></div>',
    });
    expect(pieces.drawn('two')).toBe(
      '<div class="k-s0"><b class="k-s0 x">a</b><i class="k-s1">b</i></div>',
    );
    expect(pieces.rules()).toBe(
      '.kit .k-s0.k-s0.k-s0{width: 10px}.kit .k-s1.k-s1.k-s1{gap:2px}',
    );
  });

  it('drops a fixed position, which the board cannot place', () => {
    const pieces = createPieces({
      tip: '<div style="position: fixed; left: 3px">tip</div>',
    });
    expect(pieces.drawn('tip')).toBe('<div>tip</div>');
    expect(pieces.rules()).toBe('');
  });

  it.each([
    [
      { a: '<div style="color: rgb(1, 2, 3)">a</div>' },
      'An inline style the board cannot carry: color: rgb(1, 2, 3)',
    ],
    [{ a: '<div title="style=x">a</div>' }, 'a: an inline style is left'],
    [{ a: '<p>{{name}}</p>' }, 'a: braces the canvas would read as a hole'],
    [{ a: '<p>name}}</p>' }, 'a: braces the canvas would read as a hole'],
  ])('refuses %j', (samples, problem) => {
    expect(() => createPieces(samples).drawn('a')).toThrow(problem);
  });

  it('refuses a sample it does not have', () => {
    expect(() => createPieces({}).drawn('none')).toThrow('No sample none');
  });

  it('puts a state class on its first tag, or on the tag holding a text', () => {
    const pieces = createPieces({
      row: '<div class="row"><button>A</button><button aria-selected="false">B</button></div>',
    });
    expect(pieces.drawn('row', { state: 'is-hover' })).toBe(
      '<div class="is-hover row"><button>A</button><button aria-selected="false">B</button></div>',
    );
    expect(
      pieces.drawn('row', {
        state: 'is-hover',
        at: 'aria-selected="false"',
      }),
    ).toBe(
      '<div class="row"><button>A</button><button aria-selected="false" class="is-hover">B</button></div>',
    );
    expect(() => pieces.drawn('row', { state: 'is-hover', at: 'C' })).toThrow(
      'row: no "C"',
    );
  });
});

describe('the board parts', () => {
  const pieces = createPieces({});

  it('draw a line of cells, with labels and codes only when one has them', () => {
    const plain = pieces.cell('<b>a</b>', '', '');
    expect(pieces.line(plain, '<hr>')).toBe(
      '<div class="k-line"><div class="k-cell"><div class="k-sample"><div class="k-in"><b>a</b></div></div></div>\n<hr></div>',
    );
    expect(
      pieces.lineTop(
        pieces.cell('a', 'A & B', '', 'k-full'),
        pieces.cell('b', '', '<code>', 'k-box'),
      ),
    ).toBe(
      '<div class="k-line k-tops">' +
        '<div class="k-cell k-full"><div class="k-sample k-full"><div class="k-in">a</div></div><span class="k-lab">A &amp; B</span><span class="k-code"></span></div>\n' +
        '<div class="k-cell"><div class="k-sample k-box"><div class="k-in">b</div></div><span class="k-lab"></span><span class="k-code">&lt;code&gt;</span></div>' +
        '</div>',
    );
    expect(pieces.lineFill()).toBe('<div class="k-line k-fills"></div>');
  });

  it('draw a section, its caption only when given', () => {
    expect(pieces.section('A < B', 'Why & how', 'one', 'two')).toBe(
      '<section class="k-mod">\n<h2>A &lt; B</h2>\n<p class="k-cap">Why &amp; how</p>\none\ntwo\n</section>',
    );
    expect(pieces.section('T', '', 'one')).toBe(
      '<section class="k-mod">\n<h2>T</h2>\none\n</section>',
    );
  });

  it('keep the rules given by hand after the style rules', () => {
    const own = createPieces({ a: '<i style="gap:1px">a</i>' });
    own.drawn('a');
    own.rule('.x{}');
    expect(own.rules()).toBe('.kit .k-s0.k-s0.k-s0{gap:1px}.x{}');
  });
});
