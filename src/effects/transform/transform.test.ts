import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import transform from './transform';

const schema = settingsSchema(transform.settings);
const defaults = () => defaultSettings(transform.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (transform.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(transform, withChange(change));
}

describe('Transform', () => {
  it('has its saved ID and version', () => {
    expect(transform.id).toBe('transform.transform');
    expect(transform.version).toBe(1);
    expect(transform.family).toBe('transform');
  });

  it('changes nothing by default: no move, full size, no turn', () => {
    expect(defaults()).toEqual({
      'position-x': 0,
      'position-y': 0,
      scale: 1,
      width: 1,
      height: 1,
      rotation: 0,
      'anchor-x': 0.5,
      'anchor-y': 0.5,
      edge: 'transparent',
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['position-x', -2],
    ['position-x', 2],
    ['position-y', -2],
    ['position-y', 2],
    ['scale', 0.1],
    ['scale', 10],
    ['width', 0.1],
    ['width', 10],
    ['height', 0.1],
    ['height', 10],
    ['rotation', -360],
    ['rotation', 360],
    ['anchor-x', 0],
    ['anchor-x', 1],
    ['anchor-y', 0],
    ['anchor-y', 1],
    ['edge', 'repeat'],
    ['edge', 'mirror'],
    ['edge', 'clamp'],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['position-x', -2.04],
    ['position-x', 2.04],
    ['position-y', -2.04],
    ['position-y', 2.04],
    ['scale', 0.001],
    ['scale', 10.099],
    ['width', 0.001],
    ['width', 10.099],
    ['height', 0.001],
    ['height', 10.099],
    ['rotation', -367.2],
    ['rotation', 367.2],
    ['anchor-x', -0.01],
    ['anchor-x', 1.01],
    ['anchor-y', -0.01],
    ['anchor-y', 1.01],
    ['edge', 'other'],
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

  it("gives its shader the rotation's cos and sin, worked out once, and Edge as its place in the list", () => {
    expect(rounded(numbers())).toEqual([0, 0, 1, 1, 1, 0, 0.5, 0.5, 0, 1, 0]);
    const turned = numbers({ rotation: 90, edge: 'clamp' });
    expect(turned[9]).toBeCloseTo(0, 10);
    expect(turned[10]).toBeCloseTo(1, 10);
    expect(turned[8]).toBe(3);
    const back = numbers({ rotation: -180 });
    expect(back[9]).toBeCloseTo(-1, 10);
    expect(back[10]).toBeCloseTo(0, 10);
    expect(numbers({ edge: 'repeat' })[8]).toBe(1);
    expect(numbers({ edge: 'mirror' })[8]).toBe(2);
  });
});
