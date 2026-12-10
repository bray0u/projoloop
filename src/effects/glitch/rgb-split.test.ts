import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import rgbSplit from './rgb-split';

const schema = settingsSchema(rgbSplit.settings);
const defaults = () => defaultSettings(rgbSplit.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (rgbSplit.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(rgbSplit, withChange(change));
}
function shader(): string {
  if (rgbSplit.kind !== 'plain' || rgbSplit.fragment === undefined)
    throw new Error('Not a plain effect with a fragment.');
  return rgbSplit.fragment;
}

describe('RGB split', () => {
  it('has its saved ID and version, in the Glitch family', () => {
    expect(rgbSplit.id).toBe('glitch.rgb-split');
    expect(rgbSplit.version).toBe(1);
    expect(rgbSplit.family).toBe('glitch');
  });

  it('pulls red and blue a little apart, sideways, by default', () => {
    expect(defaults()).toEqual({
      distance: 0.01,
      angle: 0,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['distance', 0],
    ['distance', 0.2],
    ['angle', -180],
    ['angle', 180],
    ['amount', 0],
    ['amount', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['distance', -0.01],
    ['distance', 0.21],
    ['angle', -181],
    ['angle', 181],
    ['amount', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it("gives its shader the angle's cos and sin, worked out once", () => {
    expect(numbers()).toEqual([0.01, 0, 1, 1, 0]);
    const turned = numbers({ distance: 0.05, angle: 90, amount: 0.5 });
    expect(turned[0]).toBe(0.05);
    expect(turned[2]).toBe(0.5);
    expect(turned[3]).toBeCloseTo(0, 10);
    expect(turned[4]).toBeCloseTo(1, 10);
    const back = numbers({ angle: -180 });
    expect(back[3]).toBeCloseTo(-1, 10);
    expect(back[4]).toBeCloseTo(0, 10);
  });

  it('names nothing in its shader with a word WGSL keeps for itself', () => {
    expect(shader()).not.toMatch(/\b(let|var) (move|from|type|shared)\b/);
  });
});
