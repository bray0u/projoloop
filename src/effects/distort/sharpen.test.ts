import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import sharpen from './sharpen';

const schema = settingsSchema(sharpen.settings);
const defaults = () => defaultSettings(sharpen.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (sharpen.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(sharpen, withChange(change));
}

describe('Sharpen', () => {
  it('has its saved ID and version', () => {
    expect(sharpen.id).toBe('distort.sharpen');
    expect(sharpen.version).toBe(1);
    expect(sharpen.family).toBe('distort');
  });

  it('starts with crisp detail: 35%, over 1% of the frame', () => {
    expect(defaults()).toEqual({
      amount: 0.35,
      radius: 0.01,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['amount', 0],
    ['amount', 5],
    ['radius', 0],
    ['radius', 0.05],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['amount', -0.05],
    ['amount', 5.05],
    ['radius', -0.001],
    ['radius', 0.051],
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

  it('gives its shader the amount, then the radius as a part of the height', () => {
    expect(rounded(numbers())).toEqual([0.35, 0.01]);
    expect(rounded(numbers({ amount: 5, radius: 0.05 }))).toEqual([5, 0.05]);
  });

  it('subtracts the shared pyramid’s bell from the picture', () => {
    if (sharpen.kind !== 'plain' || !sharpen.soft) {
      throw new Error('Not a soft effect.');
    }
    expect(sharpen.fragment).toBeUndefined();
    expect(sharpen.soft.radius).toBe('radius');
    expect(sharpen.soft.spread).toBeUndefined();
    expect(sharpen.soft.combine).toContain(
      '(input.rgb - reduced.rgb) * settings.amount',
    );
  });

  it('never lets a color pass its point’s alpha: premultiplied, it would glow', () => {
    if (sharpen.kind !== 'plain' || !sharpen.soft) {
      throw new Error('Not a soft effect.');
    }
    expect(sharpen.soft.combine).toContain(
      'clamp(sharp, vec3f(0), vec3f(input.a))',
    );
  });

  it('changes nothing at no amount or no radius', () => {
    if (sharpen.kind !== 'plain') throw new Error('Not a plain effect.');
    expect(sharpen.idle?.(withChange({ amount: 0 }))).toBe(true);
    expect(sharpen.idle?.(withChange({ radius: 0 }))).toBe(true);
    expect(sharpen.idle?.(defaults())).toBe(false);
  });
});
