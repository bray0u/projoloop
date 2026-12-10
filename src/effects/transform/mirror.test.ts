import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import mirror from './mirror';

const schema = settingsSchema(mirror.settings);
const defaults = () => defaultSettings(mirror.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (mirror.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(mirror, withChange(change));
}

describe('Mirror', () => {
  it('has its saved ID and version', () => {
    expect(mirror.id).toBe('transform.mirror');
    expect(mirror.version).toBe(1);
    expect(mirror.family).toBe('transform');
  });

  it('mirrors the left half onto the right by default', () => {
    expect(defaults()).toEqual({
      axis: 'horizontal',
      'center-x': 0.5,
      'center-y': 0.5,
      'keep-right': false,
      'keep-bottom': false,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['axis', 'vertical'],
    ['axis', 'both'],
    ['center-x', 0],
    ['center-x', 1],
    ['center-y', 0],
    ['center-y', 1],
    ['keep-right', true],
    ['keep-bottom', true],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['axis', 'other'],
    ['center-x', -0.01],
    ['center-x', 1.01],
    ['center-y', -0.01],
    ['center-y', 1.01],
    ['keep-right', 1],
    ['keep-bottom', 1],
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

  it('gives its shader the axis as its place in the list, the switches as 0 or 1', () => {
    expect(rounded(numbers())).toEqual([0, 0.5, 0.5, 0, 0]);
    expect(
      rounded(
        numbers({ axis: 'both', 'keep-right': true, 'keep-bottom': true }),
      ),
    ).toEqual([2, 0.5, 0.5, 1, 1]);
    expect(numbers({ axis: 'vertical' })[0]).toBe(1);
  });
});
