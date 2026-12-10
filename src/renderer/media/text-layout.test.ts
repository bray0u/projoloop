import { describe, expect, it } from 'vitest';
import {
  defaultTextParameters,
  type TextParameters,
} from '../../domain/definitions/text';
import { textColor, textFont, textLines } from './text-layout';

const frame = { width: 1000, height: 500 };
const metrics = { ascentPx: 80, descentPx: 20 };
const given = (change: Partial<TextParameters> = {}) => ({
  ...defaultTextParameters(),
  ...change,
});
const lines = (change: Partial<TextParameters>) =>
  textLines(given(change), frame, metrics);

describe('textFont', () => {
  it('sizes the font by the frame’s height', () => {
    expect(textFont(given({ size: 0.2 }), 'Arial', frame)).toBe(
      '400 100px "Arial"',
    );
  });

  it('says Bold and Italic', () => {
    expect(textFont(given({ bold: true, italic: true }), 'A', frame)).toBe(
      'italic 700 60px "A"',
    );
  });

  it('quotes a family name that holds a quote or a backslash', () => {
    expect(textFont(given(), 'a"b\\c', frame)).toBe('400 60px "a\\"b\\\\c"');
  });
});

describe('textLines', () => {
  it('centers one line in the frame', () => {
    expect(lines({ text: 'Hi' })).toEqual([{ words: 'Hi', x: 500, y: 280 }]);
  });

  it('puts Left and Right on the frame’s edges', () => {
    expect(lines({ text: 'Hi', align: 'left' })[0]?.x).toBe(0);
    expect(lines({ text: 'Hi', align: 'right' })[0]?.x).toBe(1000);
  });

  it('breaks lines only where Enter was pressed, centered as a block', () => {
    const long = 'a very long line '.repeat(20);
    expect(lines({ text: `${long}\n\nc` }).map((line) => line.words)).toEqual([
      long,
      '',
      'c',
    ]);
    expect(lines({ text: 'a\nb' }).map((line) => line.y)).toEqual([230, 330]);
  });

  it('spaces lines by the font’s own line height times Line spacing', () => {
    expect(
      lines({ text: 'a\nb', lineSpacing: 2 }).map((line) => line.y),
    ).toEqual([180, 380]);
  });
});

describe('textColor', () => {
  it('is the saved color in CSS', () => {
    expect(textColor([1, 0.5, 0, 0.25])).toBe('rgb(255 128 0 / 0.25)');
  });
});
