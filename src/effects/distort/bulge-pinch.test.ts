import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import bulgePinch from './bulge-pinch';

const schema = settingsSchema(bulgePinch.settings);
const defaults = () => defaultSettings(bulgePinch.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (bulgePinch.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(bulgePinch, withChange(change));
}

describe('Bulge & Pinch', () => {
  it('has its saved ID and version', () => {
    expect(bulgePinch.id).toBe('distort.bulge-pinch');
    expect(bulgePinch.version).toBe(1);
    expect(bulgePinch.family).toBe('distort');
  });

  it('starts as a lens bulge in the middle', () => {
    expect(defaults()).toEqual({
      strength: 0.35,
      radius: 0.45,
      'center-x': 0.5,
      'center-y': 0.5,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['strength', -1],
    ['strength', 1],
    ['radius', 0.01],
    ['radius', 2],
    ['center-x', 0],
    ['center-x', 1],
    ['center-y', 0],
    ['center-y', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['strength', -1.02],
    ['strength', 1.02],
    ['radius', -0.0099],
    ['radius', 2.0199],
    ['center-x', -0.01],
    ['center-x', 1.01],
    ['center-y', -0.01],
    ['center-y', 1.01],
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

  it('gives its shader a stronger bulge than pinch for the same Strength', () => {
    expect(rounded(numbers())).toEqual([0.7, 0.45, 0.5, 0.5]);
    expect(rounded(numbers({ strength: 1 }))[0]).toBe(2);
    expect(rounded(numbers({ strength: -1 }))[0]).toBe(-0.9);
    expect(rounded(numbers({ strength: 0 }))[0]).toBe(0);
  });
});
