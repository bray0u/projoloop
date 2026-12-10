import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import saturation from './saturation';

const schema = maskSettingsSchema(saturation.settings);
const defaults = () => defaultMaskSettings(saturation.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) => [
  ...maskNumbers(saturation, withChange(change), feather),
];

describe('the Saturation mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(saturation.id).toBe('saturation');
    expect(saturation.version).toBe(1);
    expect(saturation.family).toBe('picture');
    expect(saturation.feather).toBe('blur');
  });

  it('takes what is clearly colorful by default', () => {
    expect(defaults()).toEqual({
      threshold: 0.3,
      softness: 0.1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['threshold', 0],
    ['threshold', 1],
    ['softness', 0],
    ['softness', 1],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['threshold', -0.01],
    ['threshold', 1.01],
    ['softness', -0.01],
    ['softness', 1.01],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader the threshold, the softness, then Feather', () => {
    const plain = numbers();
    expect(plain).toHaveLength(4);
    expect(plain[0]).toBeCloseTo(0.3, 6);
    expect(plain[1]).toBeCloseTo(0.1, 6);
    expect(numbers({ threshold: 1, softness: 0 }, 0.5)).toEqual([1, 0, 0.5, 0]);
  });

  it('never counts a see-through point as colorful', () => {
    expect(saturation.mask).toContain('if (color.a <= 0) { return 0; }');
  });
});
