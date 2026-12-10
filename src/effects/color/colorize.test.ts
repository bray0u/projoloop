import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import colorize from './colorize';

const schema = settingsSchema(colorize.settings);
const defaults = () => defaultSettings(colorize.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (colorize.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(colorize, withChange(change));
}

describe('Colorize', () => {
  it('has its saved ID and version', () => {
    expect(colorize.id).toBe('color.colorize');
    expect(colorize.version).toBe(1);
    expect(colorize.family).toBe('color');
  });

  it('tints warm at full strength by default, keeping light and dark', () => {
    expect(defaults()).toEqual({
      hue: 30,
      saturation: 0.6,
      'preserve-luminance': true,
      strength: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['hue', 0],
    ['hue', 360],
    ['saturation', 0],
    ['saturation', 1],
    ['strength', 0],
    ['preserve-luminance', false],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['hue', -1],
    ['hue', 361],
    ['saturation', 1.01],
    ['strength', -0.01],
    ['preserve-luminance', 1],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader the hue as a part of one turn, the switch as 0 or 1', () => {
    expect(numbers()).toEqual([30 / 360, 0.6, 1, 1]);
    expect(
      numbers({ hue: 180, 'preserve-luminance': false, strength: 0.5 }),
    ).toEqual([0.5, 0.6, 0, 0.5]);
    expect(numbers({ hue: 360 })[0]).toBe(1);
  });
});
