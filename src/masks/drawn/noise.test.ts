import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import noise from './noise';

const schema = maskSettingsSchema(noise.settings);
const defaults = () => defaultMaskSettings(noise.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) => [
  ...maskNumbers(noise, withChange(change), feather),
];

describe('the Noise mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(noise.id).toBe('noise');
    expect(noise.version).toBe(1);
    expect(noise.family).toBe('drawn');
    expect(noise.feather).toBe('own');
  });

  it('covers about half the frame with soft blots by default', () => {
    expect(defaults()).toEqual({
      cells: 8,
      coverage: 0.5,
      seed: 0,
      blocks: false,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['cells', 1],
    ['cells', 128],
    ['cells', 2.5],
    ['coverage', 0],
    ['coverage', 1],
    ['seed', 999],
    ['blocks', true],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['cells', 0.99],
    ['cells', 129],
    ['coverage', 1.01],
    ['seed', -1],
    ['seed', 1000],
    ['seed', 1.5],
    ['blocks', 1],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader Blocks as 0 or 1, then Feather, in groups of four', () => {
    expect(numbers()).toEqual([8, 0.5, 0, 0, 0, 0, 0, 0]);
    expect(
      numbers({ cells: 16, coverage: 0.25, seed: 7, blocks: true }, 0.5),
    ).toEqual([16, 0.25, 7, 1, 0.5, 0, 0, 0]);
  });

  it('draws its numbers from whole-number math: the same on every machine', () => {
    expect(noise.mask).toContain('bitcast<vec2u>');
    expect(noise.mask).not.toMatch(/\bsin\(/);
  });
});
