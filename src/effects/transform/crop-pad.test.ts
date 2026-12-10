import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import cropPad from './crop-pad';

const schema = settingsSchema(cropPad.settings);
const defaults = () => defaultSettings(cropPad.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (cropPad.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(cropPad, withChange(change));
}

describe('Crop & Pad', () => {
  it('has its saved ID and version', () => {
    expect(cropPad.id).toBe('transform.crop-pad');
    expect(cropPad.version).toBe(1);
    expect(cropPad.family).toBe('transform');
  });

  it('starts as a letterbox: an eighth off the top and the bottom', () => {
    expect(defaults()).toEqual({
      mode: 'crop',
      left: 0,
      right: 0,
      top: 0.125,
      bottom: 0.125,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['left', 0],
    ['left', 1],
    ['right', 1],
    ['top', 0],
    ['bottom', 1],
    ['mode', 'pad'],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['left', -0.01],
    ['right', 1.01],
    ['top', -0.01],
    ['bottom', 1.01],
    ['mode', 'fill'],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader Crop as 0 and Pad as 1, then left, right, top, bottom', () => {
    expect(numbers()).toEqual([0, 0, 0, 0.125, 0.125]);
    expect(
      numbers({ mode: 'pad', left: 0.2, right: 0.3, top: 0.4, bottom: 0.5 }),
    ).toEqual([1, 0.2, 0.3, 0.4, 0.5]);
  });
});
