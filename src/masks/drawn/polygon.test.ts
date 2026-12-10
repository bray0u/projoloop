import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import polygon from './polygon';

const schema = maskSettingsSchema(polygon.settings);
const defaults = () => defaultMaskSettings(polygon.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) => [
  ...maskNumbers(polygon, withChange(change), feather),
];

describe('the Polygon mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(polygon.id).toBe('polygon');
    expect(polygon.version).toBe(1);
    expect(polygon.family).toBe('drawn');
    expect(polygon.feather).toBe('own');
  });

  it('draws a centered pentagon by default, not a star', () => {
    expect(defaults()).toEqual({
      sides: 5,
      'center-x': 0.5,
      'center-y': 0.5,
      size: 0.6,
      rotation: 0,
      star: 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['sides', 3],
    ['sides', 12],
    ['center-x', 0],
    ['center-y', 1],
    ['size', 0],
    ['size', 3],
    ['rotation', -180],
    ['rotation', 180],
    ['star', 1],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['sides', 2],
    ['sides', 13],
    ['sides', 5.5],
    ['center-x', 1.01],
    ['size', 3.01],
    ['rotation', -181],
    ['star', 1.01],
    ['star', -0.01],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader the rotation in radians, then Feather, in groups of four', () => {
    const plain = numbers();
    expect(plain).toHaveLength(8);
    expect(plain.slice(0, 3)).toEqual([5, 0.5, 0.5]);
    expect(plain[3]).toBeCloseTo(0.6, 6);
    expect(plain.slice(4)).toEqual([0, 0, 0, 0]);
    const turned = numbers({ sides: 3, rotation: 180, star: 1 }, 1);
    expect(turned[0]).toBe(3);
    expect(turned[4]).toBeCloseTo(Math.PI, 6);
    expect(turned.slice(5, 7)).toEqual([1, 1]);
  });
});
