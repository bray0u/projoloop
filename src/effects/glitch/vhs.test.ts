import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import vhs from './vhs';

const schema = settingsSchema(vhs.settings);
const defaults = () => defaultSettings(vhs.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (vhs.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(vhs, withChange(change));
}
function shader(): string {
  if (vhs.kind !== 'plain' || vhs.fragment === undefined)
    throw new Error('Not a plain effect with a fragment.');
  return vhs.fragment;
}

describe('VHS', () => {
  it('has its saved ID and version, in the Glitch family', () => {
    expect(vhs.id).toBe('glitch.vhs');
    expect(vhs.version).toBe(1);
    expect(vhs.family).toBe('glitch');
  });

  it('shows a worn tape at once by default, the tape standing still', () => {
    expect(defaults()).toEqual({
      'color-bleed': 0.5,
      wobble: 0.3,
      tracking: 0.5,
      noise: 0.3,
      'scan-lines': 0.4,
      phase: 0,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['color-bleed', 0],
    ['color-bleed', 1],
    ['wobble', 1],
    ['tracking', 0],
    ['noise', 1],
    ['scan-lines', 0],
    ['phase', 0],
    ['phase', 1],
    ['amount', 0],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['color-bleed', 1.01],
    ['wobble', -0.01],
    ['tracking', 1.01],
    ['noise', -0.01],
    ['scan-lines', 1.01],
    ['phase', -0.01],
    ['phase', 1.01],
    ['amount', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader its settings as saved, Phase before Amount', () => {
    expect(numbers()).toEqual([0.5, 0.3, 0.5, 0.3, 0.4, 0, 1]);
    expect(numbers({ phase: 0.25, amount: 0.5, 'scan-lines': 1 })).toEqual([
      0.5, 0.3, 0.5, 0.3, 1, 0.25, 0.5,
    ]);
  });

  it('draws its random numbers from Phase, never from a clock', () => {
    expect(shader()).toContain('let tick = i32(settings.phase * 1000);');
    expect(shader()).not.toMatch(/\bsin\([^)]*time/);
  });

  it('names nothing in its shader with a word WGSL keeps for itself', () => {
    expect(shader()).not.toMatch(/\b(let|var) (move|from|type|shared)\b/);
  });
});
