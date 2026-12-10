import { describe, expect, it } from 'vitest';
import { britishWords, isProse, isRead } from './check.mjs';

const words = (text: string, quotes = false) =>
  britishWords(text, { quotes }).map(({ word }) => word);

describe('US English in the tracked files', () => {
  it('finds each British spelling and its forms, with its line', () => {
    const text = 'a color\nthe colour, coloured\n\ngrey centre: centred';
    expect(britishWords(text)).toEqual([
      { line: 2, word: 'colour' },
      { line: 2, word: 'coloured' },
      { line: 4, word: 'grey' },
      { line: 4, word: 'centre' },
      { line: 4, word: 'centred' },
    ]);
    expect(words('behaviour, favourite, centring, Greys')).toEqual([
      'behaviour',
      'favourite',
      'centring',
      'Greys',
    ]);
  });

  it('reads the lines of a file with Windows line endings', () => {
    expect(britishWords('one\r\ngrey')).toEqual([{ line: 2, word: 'grey' }]);
  });

  it('finds none in US spelling', () => {
    expect(words('color gray center behavior favor centered')).toEqual([]);
  });

  it('reads a name part by part: backgroundColour, GREY_LEVEL, not recentRequest', () => {
    expect(words('const backgroundColour = GREY_LEVEL;')).toEqual([
      'Colour',
      'GREY',
    ]);
    expect(words('recentRequestSchema; concentrE; agrey')).toEqual([]);
  });

  it('in prose, leaves what stands between double quotes', () => {
    const said = 'The user: "use the colour grey", a “centre” and grey.';
    expect(words(said, true)).toEqual(['grey']);
    expect(words(said)).toHaveLength(4);
    expect(britishWords('a "colour"')).toHaveLength(1);
    expect(words('"colour\ngrey"', true)).toEqual(['colour', 'grey']);
  });

  it('reads Markdown as prose, and skips outside code, closed tasks, itself and pictures', () => {
    expect(isProse('docs/features/run.md')).toBe(true);
    expect(isProse('src/domain/strings.ts')).toBe(false);
    const skipped = [
      'native/link/vendor/asio/asio.hpp',
      'tasks/archive/001-x.md',
      'scripts/words-lint/check.mjs',
      'package-lock.json',
      'src/domain/__snapshots__/a.test.ts.snap',
      'docs/a.png',
      'docs/a.jpg',
      'build/icon.ico',
    ];
    expect(skipped.filter(isRead)).toEqual([]);
    const read = [
      'tasks/212-x.md',
      'src/native/link/vendor/x.ts',
      'docs/tasks/archive/x.md',
      'src/package-lock.json.ts',
      'src/snap.ts',
    ];
    expect(read.filter(isRead)).toEqual(read);
  });
});
