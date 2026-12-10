import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import sliceShift from './slice-shift';

const schema = settingsSchema(sliceShift.settings);
const defaults = () => defaultSettings(sliceShift.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (sliceShift.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(sliceShift, withChange(change));
}
function shader(): string {
  if (sliceShift.kind !== 'plain' || sliceShift.fragment === undefined)
    throw new Error('Not a plain effect with a fragment.');
  return sliceShift.fragment;
}

describe('Slice shift', () => {
  it('has its saved ID and version, in the Glitch family', () => {
    expect(sliceShift.id).toBe('glitch.slice-shift');
    expect(sliceShift.version).toBe(1);
    expect(sliceShift.family).toBe('glitch');
  });

  it('pushes about half of twelve lying slices by default', () => {
    expect(defaults()).toEqual({
      direction: 'horizontal',
      slices: 12,
      shift: 0.1,
      share: 0.5,
      seed: 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['direction', 'vertical'],
    ['slices', 2],
    ['slices', 64],
    ['shift', 0],
    ['shift', 1],
    ['share', 0],
    ['share', 1],
    ['seed', 0],
    ['seed', 999],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['direction', 'diagonal'],
    ['slices', 1],
    ['slices', 65],
    ['slices', 2.5],
    ['shift', 1.01],
    ['share', -0.01],
    ['seed', 1000],
    ['seed', 0.5],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader Horizontal as 0 and Vertical as 1', () => {
    expect(numbers()).toEqual([0, 12, 0.1, 0.5, 0]);
    expect(
      numbers({ direction: 'vertical', slices: 5, share: 1, seed: 4 }),
    ).toEqual([1, 5, 0.1, 1, 4]);
  });

  it('names nothing in its shader with a word WGSL keeps for itself', () => {
    expect(shader()).not.toMatch(/\b(let|var) (move|from|type|shared)\b/);
  });
});
