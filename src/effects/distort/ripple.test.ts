import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import ripple from './ripple';

const schema = settingsSchema(ripple.settings);
const defaults = () => defaultSettings(ripple.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (ripple.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(ripple, withChange(change));
}

describe('Ripple', () => {
  it('has its saved ID and version', () => {
    expect(ripple.id).toBe('distort.ripple');
    expect(ripple.version).toBe(1);
    expect(ripple.family).toBe('distort');
  });

  it('ripples from the middle by default, standing still', () => {
    expect(defaults()).toEqual({
      amplitude: 0.02,
      frequency: 8,
      phase: 0,
      radius: 1,
      'center-x': 0.5,
      'center-y': 0.5,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['amplitude', 0],
    ['amplitude', 0.2],
    ['frequency', 1],
    ['frequency', 50],
    ['phase', 0],
    ['phase', 1],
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
    ['amplitude', -0.002],
    ['amplitude', 0.202],
    ['frequency', 0.51],
    ['frequency', 50.49],
    ['phase', -0.01],
    ['phase', 1.01],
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

  it('gives its shader its six settings as saved, Phase third', () => {
    expect(rounded(numbers())).toEqual([0.02, 8, 0, 1, 0.5, 0.5]);
    expect(rounded(numbers({ phase: 0.75, frequency: 50 }))).toEqual([
      0.02, 50, 0.75, 1, 0.5, 0.5,
    ]);
  });
});
