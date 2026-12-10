import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import levels from './levels';

const schema = settingsSchema(levels.settings);
const defaults = () => defaultSettings(levels.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (levels.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(levels, withChange(change));
}

describe('Levels', () => {
  it('has its saved ID and version', () => {
    expect(levels.id).toBe('color.levels');
    expect(levels.version).toBe(1);
    expect(levels.family).toBe('color');
  });

  it('starts with deeper blacks: input black at 8%, the rest neutral', () => {
    expect(defaults()).toEqual({
      'input-black': 0.08,
      'input-white': 1,
      midtone: 1,
      'output-black': 0,
      'output-white': 1,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['input-black', 0],
    ['input-black', 1],
    ['input-white', 0],
    ['input-white', 1],
    ['midtone', 0.2],
    ['midtone', 5],
    ['output-black', 0],
    ['output-black', 1],
    ['output-white', 0],
    ['output-white', 1],
    ['amount', 0],
    ['amount', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['input-black', -0.01],
    ['input-black', 1.01],
    ['input-white', -0.01],
    ['input-white', 1.01],
    ['midtone', 0.152],
    ['midtone', 5.048],
    ['output-black', -0.01],
    ['output-black', 1.01],
    ['output-white', -0.01],
    ['output-white', 1.01],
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

  const rounded = (values: number[]) =>
    values.map((value) => Math.round(value * 1e6) / 1e6);

  it('gives its shader its six settings as saved', () => {
    expect(rounded(numbers())).toEqual([0.08, 1, 1, 0, 1, 1]);
    expect(
      rounded(numbers({ 'input-black': 0.1, midtone: 2, 'output-white': 0.9 })),
    ).toEqual([0.1, 1, 2, 0, 0.9, 1]);
  });
});
