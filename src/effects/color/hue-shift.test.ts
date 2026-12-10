import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import hueShift from './hue-shift';

const schema = settingsSchema(hueShift.settings);
const defaults = () => defaultSettings(hueShift.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (hueShift.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(hueShift, withChange(change));
}

describe('Hue shift', () => {
  it('has its saved ID and version', () => {
    expect(hueShift.id).toBe('color.hue-shift');
    expect(hueShift.version).toBe(1);
    expect(hueShift.family).toBe('color');
  });

  it('changes nothing by default: no turn, at full amount', () => {
    expect(defaults()).toEqual({
      hue: 0,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['hue', -180],
    ['hue', 180],
    ['amount', 0],
    ['amount', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['hue', -183.6],
    ['hue', 183.6],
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

  it("gives its shader the hue's cos and sin, worked out once", () => {
    expect(rounded(numbers())).toEqual([0, 1, 1, 0]);
    const half = numbers({ hue: -180, amount: 0.5 });
    expect(half[1]).toBe(0.5);
    expect(half[2]).toBeCloseTo(-1, 10);
    expect(half[3]).toBeCloseTo(0, 10);
    const quarter = numbers({ hue: 90 });
    expect(quarter[2]).toBeCloseTo(0, 10);
    expect(quarter[3]).toBeCloseTo(1, 10);
  });
});
