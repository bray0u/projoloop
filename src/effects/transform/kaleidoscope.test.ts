import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import kaleidoscope from './kaleidoscope';

const schema = settingsSchema(kaleidoscope.settings);
const defaults = () => defaultSettings(kaleidoscope.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (kaleidoscope.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(kaleidoscope, withChange(change));
}

describe('Kaleidoscope', () => {
  it('has its saved ID and version', () => {
    expect(kaleidoscope.id).toBe('transform.kaleidoscope');
    expect(kaleidoscope.version).toBe(1);
    expect(kaleidoscope.family).toBe('transform');
  });

  it('shows six wedges around the middle by default', () => {
    expect(defaults()).toEqual({
      segments: 6,
      'center-x': 0.5,
      'center-y': 0.5,
      rotation: 0,
      'source-rotation': 0,
      scale: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['segments', 2],
    ['segments', 32],
    ['center-x', 0],
    ['center-x', 1],
    ['center-y', 0],
    ['center-y', 1],
    ['rotation', -360],
    ['rotation', 360],
    ['source-rotation', -360],
    ['source-rotation', 360],
    ['scale', 0.1],
    ['scale', 10],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['segments', 1],
    ['segments', 33],
    ['segments', 2.5],
    ['center-x', -0.01],
    ['center-x', 1.01],
    ['center-y', -0.01],
    ['center-y', 1.01],
    ['rotation', -367.2],
    ['rotation', 367.2],
    ['source-rotation', -367.2],
    ['source-rotation', 367.2],
    ['scale', 0.001],
    ['scale', 10.099],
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

  it('gives its shader both rotations in radians', () => {
    expect(rounded(numbers())).toEqual([6, 0.5, 0.5, 0, 0, 1]);
    const turned = rounded(numbers({ rotation: 90, 'source-rotation': -180 }));
    expect(turned[3]).toBe(1.570796);
    expect(turned[4]).toBe(-3.141593);
  });
});
