import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import blur from './blur';

const schema = settingsSchema(blur.settings);
const defaults = () => defaultSettings(blur.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (blur.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(blur, withChange(change));
}

describe('Blur', () => {
  it('has its saved ID and version', () => {
    expect(blur.id).toBe('distort.blur');
    expect(blur.version).toBe(1);
    expect(blur.family).toBe('distort');
  });

  it('blurs a little by default, at full amount', () => {
    expect(defaults()).toEqual({
      radius: 0.01,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['radius', 0],
    ['radius', 0.1],
    ['amount', 0],
    ['amount', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['radius', -0.001],
    ['radius', 0.11],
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

  it('gives its shader the radius as a part of the height, then the amount', () => {
    expect(numbers()).toEqual([0.01, 1]);
    expect(numbers({ radius: 0.05, amount: 0.25 })).toEqual([0.05, 0.25]);
  });

  it('spreads by the shared pyramid: no fragment, no spread', () => {
    if (blur.kind !== 'plain' || !blur.soft) {
      throw new Error('Not a soft effect.');
    }
    expect(blur.fragment).toBeUndefined();
    expect(blur.soft.radius).toBe('radius');
    expect(blur.soft.spread).toBeUndefined();
    expect(blur.soft.combine).toContain(
      'fn combine(input: vec4f, reduced: vec4f) -> vec4f',
    );
    expect(blur.soft.combine).toContain('mix(input, reduced, settings.amount)');
  });
});
