import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import pixelate from './pixelate';

const schema = settingsSchema(pixelate.settings);
const defaults = () => defaultSettings(pixelate.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (pixelate.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(pixelate, withChange(change));
}

describe('Pixelate', () => {
  it('has its saved ID and version', () => {
    expect(pixelate.id).toBe('distort.pixelate');
    expect(pixelate.version).toBe(1);
    expect(pixelate.family).toBe('distort');
  });

  it('shows blocks of 3% of the width by default', () => {
    expect(defaults()).toEqual({
      size: 0.03,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['size', 0.001],
    ['size', 0.5],
    ['amount', 0],
    ['amount', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['size', -0.00399],
    ['size', 0.50499],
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

  it('gives its shader the block size, then the amount', () => {
    expect(rounded(numbers())).toEqual([0.03, 1]);
    expect(rounded(numbers({ size: 0.5, amount: 0 }))).toEqual([0.5, 0]);
  });
});
