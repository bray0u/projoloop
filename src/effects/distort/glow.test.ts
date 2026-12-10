import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import glow from './glow';

const schema = settingsSchema(glow.settings);
const defaults = () => defaultSettings(glow.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (glow.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(glow, withChange(change));
}

describe('Glow', () => {
  it('has its saved ID and version', () => {
    expect(glow.id).toBe('distort.glow');
    expect(glow.version).toBe(1);
    expect(glow.family).toBe('distort');
  });

  it('glows around the bright parts by default, over the picture itself', () => {
    expect(defaults()).toEqual({
      threshold: 0.6,
      softness: 0.2,
      radius: 0.03,
      intensity: 1,
      original: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['threshold', 0],
    ['threshold', 1],
    ['softness', 0],
    ['radius', 0],
    ['radius', 0.1],
    ['intensity', 0],
    ['intensity', 4],
    ['original', 0],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['threshold', 1.01],
    ['softness', -0.01],
    ['radius', 0.11],
    ['intensity', 4.01],
    ['intensity', -0.01],
    ['original', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader threshold, softness, radius, intensity, then original', () => {
    expect(numbers()).toEqual([0.6, 0.2, 0.03, 1, 1]);
    expect(
      numbers({
        threshold: 0.1,
        softness: 0,
        radius: 0.1,
        intensity: 4,
        original: 0,
      }),
    ).toEqual([0.1, 0, 0.1, 4, 0]);
  });
});

describe('Glow on the shared pyramid', () => {
  function soft() {
    if (glow.kind !== 'plain' || !glow.soft) {
      throw new Error('Not a soft effect.');
    }
    return glow.soft;
  }

  it('spreads by its radius setting, with no fragment of its own', () => {
    if (glow.kind !== 'plain') throw new Error('Not a plain effect.');
    expect(glow.fragment).toBeUndefined();
    expect(soft().radius).toBe('radius');
  });

  it('spreads only the light above Threshold, picked at full size', () => {
    expect(soft().spread).toContain('fn spread(color: vec4f) -> vec4f');
    expect(soft().spread).toContain(
      'smoothstep(settings.threshold - half, settings.threshold + half, luma)',
    );
  });

  it('adds the spread light over the picture kept by Original', () => {
    expect(soft().combine).toContain(
      'fn combine(input: vec4f, reduced: vec4f) -> vec4f',
    );
    expect(soft().combine).toContain(
      'input.rgb * settings.original + reduced.rgb * settings.intensity',
    );
  });
});
