import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import tile from './tile';

const schema = settingsSchema(tile.settings);
const defaults = () => defaultSettings(tile.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (tile.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(tile, withChange(change));
}

describe('Tile', () => {
  it('has its saved ID and version', () => {
    expect(tile.id).toBe('transform.tile');
    expect(tile.version).toBe(1);
    expect(tile.family).toBe('transform');
  });

  it('repeats the picture two by two by default', () => {
    expect(defaults()).toEqual({
      'count-x': 2,
      'count-y': 2,
      'offset-x': 0,
      'offset-y': 0,
      mirror: false,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['count-x', 1],
    ['count-x', 32],
    ['count-y', 1],
    ['count-y', 32],
    ['offset-x', -1],
    ['offset-x', 1],
    ['offset-y', -1],
    ['offset-y', 1],
    ['mirror', true],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['count-x', 0.69],
    ['count-x', 32.31],
    ['count-y', 0.69],
    ['count-y', 32.31],
    ['offset-x', -1.02],
    ['offset-x', 1.02],
    ['offset-y', -1.02],
    ['offset-y', 1.02],
    ['mirror', 1],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  const rounded = (values: number[]) =>
    values.map((value) => Math.round(value * 1e6) / 1e6);

  it('gives its shader counts, offsets, then Mirror as 0 or 1', () => {
    expect(rounded(numbers())).toEqual([2, 2, 0, 0, 0]);
    expect(
      rounded(numbers({ 'count-x': 3.5, 'offset-y': -0.25, mirror: true })),
    ).toEqual([3.5, 2, 0, -0.25, 1]);
  });
});
