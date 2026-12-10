import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import bars from './bars';

const schema = maskSettingsSchema(bars.settings);
const defaults = () => defaultMaskSettings(bars.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) => [
  ...maskNumbers(bars, withChange(change), feather),
];

describe('the Bars mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(bars.id).toBe('bars');
    expect(bars.version).toBe(1);
    expect(bars.family).toBe('drawn');
    expect(bars.feather).toBe('own');
  });

  it('draws eight upright bars by default, as wide as the gaps', () => {
    expect(defaults()).toEqual({
      count: 8,
      angle: 0,
      width: 0.5,
      offset: 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['count', 1],
    ['count', 64],
    ['count', 2.5],
    ['angle', -180],
    ['angle', 180],
    ['width', 0],
    ['width', 1],
    ['offset', -1],
    ['offset', 1],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['count', 0.99],
    ['count', 64.1],
    ['angle', 181],
    ['width', 1.01],
    ['offset', -1.01],
    ['offset', 1.01],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader the angle in radians, then Feather, in groups of four', () => {
    expect(numbers()).toEqual([8, 0, 0.5, 0, 0, 0, 0, 0]);
    const turned = numbers({ count: 3, angle: 90, offset: -0.5 }, 0.25);
    expect(turned).toHaveLength(8);
    expect(turned[0]).toBe(3);
    expect(turned[1]).toBeCloseTo(Math.PI / 2, 6);
    expect(turned.slice(2, 5)).toEqual([0.5, -0.5, 0.25]);
  });
});
