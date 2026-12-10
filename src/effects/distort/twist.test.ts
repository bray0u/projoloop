import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import twist from './twist';

const schema = settingsSchema(twist.settings);
const defaults = () => defaultSettings(twist.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (twist.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(twist, withChange(change));
}

describe('Twist', () => {
  it('has its saved ID and version', () => {
    expect(twist.id).toBe('distort.twist');
    expect(twist.version).toBe(1);
    expect(twist.family).toBe('distort');
  });

  it('starts as a soft spiral: the middle turned an eighth', () => {
    expect(defaults()).toEqual({
      angle: 45,
      radius: 0.5,
      'center-x': 0.5,
      'center-y': 0.5,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['angle', -720],
    ['angle', 720],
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
    ['angle', -734.4],
    ['angle', 734.4],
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

  it('gives its shader the angle in radians', () => {
    expect(rounded(numbers())).toEqual([0.785398, 0.5, 0.5, 0.5]);
    expect(rounded(numbers({ angle: 180 }))[0]).toBe(3.141593);
    expect(rounded(numbers({ angle: -720 }))[0]).toBe(-12.566371);
  });
});
