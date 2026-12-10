import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import vignette from './vignette';

const schema = settingsSchema(vignette.settings);
const defaults = () => defaultSettings(vignette.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (vignette.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(vignette, withChange(change));
}

describe('Vignette', () => {
  it('has its saved ID and version', () => {
    expect(vignette.id).toBe('mask.vignette');
    expect(vignette.version).toBe(1);
    expect(vignette.family).toBe('mask');
  });

  it('starts as a soft vignette: a centered ellipse fading toward the edges', () => {
    expect(defaults()).toEqual({
      'center-x': 0.5,
      'center-y': 0.5,
      radius: 0.7,
      roundness: 1,
      feather: 0.35,
      amount: 0.6,
      invert: false,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['center-x', 0],
    ['center-y', 1],
    ['radius', 0],
    ['radius', 2],
    ['roundness', 0],
    ['feather', 0],
    ['feather', 1],
    ['amount', 0],
    ['invert', true],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['center-x', -0.01],
    ['center-y', 1.01],
    ['radius', 2.01],
    ['roundness', 1.01],
    ['feather', -0.01],
    ['amount', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader its settings as saved, Invert as 0 or 1', () => {
    expect(numbers()).toEqual([0.5, 0.5, 0.7, 1, 0.35, 0.6, 0]);
    expect(
      numbers({ 'center-x': 0.25, radius: 1.5, roundness: 0, invert: true }),
    ).toEqual([0.25, 0.5, 1.5, 0, 0.35, 0.6, 1]);
  });
});
