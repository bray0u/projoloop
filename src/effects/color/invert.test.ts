import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import invert from './invert';

const schema = settingsSchema(invert.settings);
const defaults = () => defaultSettings(invert.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (invert.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(invert, withChange(change));
}

describe('Invert', () => {
  it('has its saved ID and version', () => {
    expect(invert.id).toBe('color.invert');
    expect(invert.version).toBe(1);
    expect(invert.family).toBe('color');
  });

  it('inverts the colors fully by default, and leaves alpha', () => {
    expect(defaults()).toEqual({
      amount: 1,
      'invert-alpha': false,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['amount', 0],
    ['amount', 1],
    ['invert-alpha', true],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['amount', -0.01],
    ['amount', 1.01],
    ['invert-alpha', 1],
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

  it('gives its shader the amount, then Invert alpha as 0 or 1', () => {
    expect(rounded(numbers())).toEqual([1, 0]);
    expect(rounded(numbers({ amount: 0.25, 'invert-alpha': true }))).toEqual([
      0.25, 1,
    ]);
  });
});
