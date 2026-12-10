import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import checkerboard from './checkerboard';

const schema = maskSettingsSchema(checkerboard.settings);
const defaults = () => defaultMaskSettings(checkerboard.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) => [
  ...maskNumbers(checkerboard, withChange(change), feather),
];

describe('the Checkerboard mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(checkerboard.id).toBe('checkerboard');
    expect(checkerboard.version).toBe(1);
    expect(checkerboard.family).toBe('drawn');
    expect(checkerboard.feather).toBe('own');
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('draws square cells on a 16:9 frame by default: 8 by 4.5', () => {
    expect(defaults()).toEqual({
      columns: 8,
      rows: 4.5,
      'offset-x': 0,
      'offset-y': 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['columns', 1],
    ['columns', 64],
    ['rows', 1],
    ['rows', 64],
    ['offset-x', -2],
    ['offset-x', 2],
    ['offset-y', -2],
    ['offset-y', 2],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['columns', 0.99],
    ['columns', 64.1],
    ['rows', 0.5],
    ['rows', 65],
    ['offset-x', -2.01],
    ['offset-y', 2.01],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('gives its shader columns, rows, the offsets, then Feather, in groups of four', () => {
    expect(numbers()).toEqual([8, 4.5, 0, 0, 0, 0, 0, 0]);
    expect(numbers({ columns: 3, 'offset-x': 0.5 }, 0.25)).toEqual([
      3, 4.5, 0.5, 0, 0.25, 0, 0, 0,
    ]);
  });
});
