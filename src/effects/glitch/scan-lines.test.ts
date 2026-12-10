import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import scanLines from './scan-lines';

const schema = settingsSchema(scanLines.settings);
const defaults = () => defaultSettings(scanLines.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (scanLines.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(scanLines, withChange(change));
}
function shader(): string {
  if (scanLines.kind !== 'plain' || scanLines.fragment === undefined)
    throw new Error('Not a plain effect with a fragment.');
  return scanLines.fragment;
}

describe('Scan lines', () => {
  it('has its saved ID and version, in the Glitch family', () => {
    expect(scanLines.id).toBe('glitch.scan-lines');
    expect(scanLines.version).toBe(1);
    expect(scanLines.family).toBe('glitch');
  });

  it('draws 240 half-dark lines by default, standing still', () => {
    expect(defaults()).toEqual({
      lines: 240,
      darkness: 0.5,
      thickness: 0.5,
      offset: 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['lines', 2],
    ['lines', 1080],
    ['lines', 12.5],
    ['darkness', 0],
    ['darkness', 1],
    ['thickness', 0],
    ['thickness', 1],
    ['offset', -1],
    ['offset', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['lines', 1.9],
    ['lines', 1081],
    ['darkness', 1.01],
    ['thickness', -0.01],
    ['offset', -1.01],
    ['offset', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader lines, darkness, thickness, then offset', () => {
    expect(numbers()).toEqual([240, 0.5, 0.5, 0]);
    expect(
      numbers({ lines: 10, darkness: 1, thickness: 0.2, offset: -0.5 }),
    ).toEqual([10, 1, 0.2, -0.5]);
  });

  it('leaves alpha as it is: the lines are dark, not see-through', () => {
    expect(shader()).toMatch(/return vec4f\(input\.rgb \* [^;]*, input\.a\);/);
  });
});
