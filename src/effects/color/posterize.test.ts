import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import posterize from './posterize';

const schema = settingsSchema(posterize.settings);
const defaults = () => defaultSettings(posterize.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (posterize.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(posterize, withChange(change));
}

describe('Posterize', () => {
  it('has its saved ID and version', () => {
    expect(posterize.id).toBe('color.posterize');
    expect(posterize.version).toBe(1);
    expect(posterize.family).toBe('color');
  });

  it('keeps four levels of each color by default', () => {
    expect(defaults()).toEqual({
      levels: 4,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['levels', 2],
    ['levels', 32],
    ['amount', 0],
    ['amount', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['levels', 1],
    ['levels', 33],
    ['levels', 2.5],
    ['amount', -0.01],
    ['amount', 1.01],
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

  it('gives its shader the levels, then the amount', () => {
    expect(rounded(numbers())).toEqual([4, 1]);
    expect(rounded(numbers({ levels: 32, amount: 0.5 }))).toEqual([32, 0.5]);
  });
});
