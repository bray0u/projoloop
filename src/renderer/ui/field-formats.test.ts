import { describe, expect, it } from 'vitest';
import { hexColorFormat, numberFormat, readingText } from './field-formats';

describe('numberFormat', () => {
  const plain = numberFormat(1);
  const percent = numberFormat(100);

  it('shows a saved value in the field unit, without float noise', () => {
    expect(plain.format(0.5)).toBe('0.5');
    expect(plain.format(90)).toBe('90');
    expect(percent.format(0.55)).toBe('55');
    expect(percent.format(0.07)).toBe('7');
    expect(percent.format(1 / 3)).toBe('33.3333');
    expect(percent.format(1)).toBe('100');
  });

  it('reads typed text back into the saved unit', () => {
    expect(plain.parse('1.5')).toBe(1.5);
    expect(plain.parse('  45 ')).toBe(45);
    expect(plain.parse('-2')).toBe(-2);
    expect(percent.parse('55')).toBe(0.55);
    expect(percent.parse('150')).toBe(1.5);
  });

  it('does not understand text that is not a finite number', () => {
    expect(plain.parse('')).toBeUndefined();
    expect(plain.parse('   ')).toBeUndefined();
    expect(plain.parse('abc')).toBeUndefined();
    expect(plain.parse('1,5')).toBeUndefined();
    expect(plain.parse('Infinity')).toBeUndefined();
    expect(percent.parse('12px')).toBeUndefined();
  });
});

describe('readingText', () => {
  it('rounds a live value for reading: fewer decimals the larger it is', () => {
    expect(readingText('76.4706')).toBe('76.5');
    expect(readingText('180.235')).toBe('180.2');
    expect(readingText('3.14159')).toBe('3.14');
    expect(readingText('0.4706')).toBe('0.471');
    expect(readingText('-0.04')).toBe('-0.04');
    expect(readingText('50')).toBe('50');
    expect(readingText('#ff0000')).toBe('#ff0000');
  });
});

describe('hexColorFormat', () => {
  it('shows encoded sRGB components as #RRGGBB', () => {
    expect(hexColorFormat.format([0, 0, 0])).toBe('#000000');
    expect(hexColorFormat.format([1, 1, 1])).toBe('#FFFFFF');
    expect(hexColorFormat.format([1, 128 / 255, 10 / 255])).toBe('#FF800A');
    expect(hexColorFormat.format([0.5, 0.5, 0.5])).toBe('#808080');
  });

  it('reads #RRGGBB, with or without the #, in either case', () => {
    expect(hexColorFormat.parse('#FF8000')).toEqual([1, 128 / 255, 0]);
    expect(hexColorFormat.parse(' ff8000 ')).toEqual([1, 128 / 255, 0]);
    expect(hexColorFormat.parse('#000000')).toEqual([0, 0, 0]);
  });

  it('does not understand anything else', () => {
    expect(hexColorFormat.parse('red')).toBeUndefined();
    expect(hexColorFormat.parse('#FFF')).toBeUndefined();
    expect(hexColorFormat.parse('#FF80000')).toBeUndefined();
    expect(hexColorFormat.parse('##FF8000')).toBeUndefined();
    expect(hexColorFormat.parse('#GG8000')).toBeUndefined();
    expect(hexColorFormat.parse('x#FF8000')).toBeUndefined();
    expect(hexColorFormat.parse('')).toBeUndefined();
  });
});
