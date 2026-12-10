import { describe, expect, it } from 'vitest';
import { qrCode } from './qr';

const rows = (text: string) =>
  (qrCode(text) ?? []).map((row) =>
    row.map((dark) => (dark ? '#' : '.')).join(''),
  );

function hashOf(signs: string): string {
  let hash = 0x811c9dc5;
  for (const sign of signs) {
    hash = Math.imul(hash ^ sign.charCodeAt(0), 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

const print = (text: string) => hashOf(rows(text).join('\n'));

describe('qrCode', () => {
  it('draws the code of a short text', () => {
    expect(rows('A')).toEqual([
      '#######.#..#..#######',
      '#.....#.#####.#.....#',
      '#.###.#...#.#.#.###.#',
      '#.###.#.##.##.#.###.#',
      '#.###.#..###..#.###.#',
      '#.....#..#.##.#.....#',
      '#######.#.#.#.#######',
      '........##.##........',
      '#.##.###..###.#..#.##',
      '.#.##..#.#.####..#...',
      '##..###.##.#.....##.#',
      '#.##.#.....#..#####..',
      '#..####..#..#..#..#..',
      '........#.##..#..#..#',
      '#######.#..##..#.#...',
      '#.....#.##.....##.##.',
      '#.###.#..##.#####...#',
      '#.###.#.####..######.',
      '#.###.#.#.#.#.##.....',
      '#.....#...#..#.#..#.#',
      '#######.#....#..#....',
    ]);
  });

  it('draws a Remote address, and each larger size', () => {
    expect(print('http://192.168.1.20:47820/?t=0123456789abcdefABCDEF')).toBe(
      'd5f80660',
    );
    expect(print('hello world 12345678901234')).toBe('b72a3f53');
    expect(print('x'.repeat(40))).toBe('6fceb4db');
    expect(print('z'.repeat(106))).toBe('bf3856');
  });

  it('draws 300 texts of every length the same as before', () => {
    let seed = 12345;
    const next = () =>
      (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8;
    const signs =
      'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.:/?=& ';
    const prints: string[] = [];
    for (let count = 0; count < 300; count += 1) {
      const length = count < 107 ? count : next() % 107;
      let text = '';
      for (let at = 0; at < length; at += 1) {
        text += signs[next() % signs.length] ?? '';
      }
      prints.push(print(text));
    }
    expect(hashOf(prints.join(' '))).toBe('c07f8918');
  });

  it('grows with the text: the smallest size that holds it', () => {
    const size = (bytes: number) => qrCode('a'.repeat(bytes))?.length;
    expect([0, 14, 15, 26, 27, 42, 43, 62, 63, 84, 85, 106].map(size)).toEqual([
      21, 21, 25, 25, 29, 29, 33, 33, 37, 37, 41, 41,
    ]);
  });

  it('counts bytes, not letters', () => {
    expect(qrCode('é'.repeat(7))?.length).toBe(21);
    expect(qrCode('é'.repeat(8))?.length).toBe(25);
  });

  it('is square', () => {
    const code = qrCode('http://10.0.0.2:47820/?t=k') ?? [];
    expect(code.every((row) => row.length === code.length)).toBe(true);
  });

  it('has none for a text too long to hold', () => {
    expect(qrCode('a'.repeat(107))).toBeUndefined();
  });
});
