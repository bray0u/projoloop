import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import blockGlitch from './block-glitch';

const schema = settingsSchema(blockGlitch.settings);
const defaults = () => defaultSettings(blockGlitch.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (blockGlitch.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(blockGlitch, withChange(change));
}
function shader(): string {
  if (blockGlitch.kind !== 'plain' || blockGlitch.fragment === undefined)
    throw new Error('Not a plain effect with a fragment.');
  return blockGlitch.fragment;
}

describe('Block glitch', () => {
  it('has its saved ID and version, in the Glitch family', () => {
    expect(blockGlitch.id).toBe('glitch.block-glitch');
    expect(blockGlitch.version).toBe(1);
    expect(blockGlitch.family).toBe('glitch');
  });

  it('breaks about a fifth of the blocks by default', () => {
    expect(defaults()).toEqual({
      blocks: 12,
      share: 0.2,
      shift: 0.15,
      color: 0.5,
      seed: 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['blocks', 2],
    ['blocks', 64],
    ['share', 0],
    ['share', 1],
    ['shift', 0],
    ['shift', 1],
    ['color', 0],
    ['color', 1],
    ['seed', 999],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['blocks', 1],
    ['blocks', 65],
    ['blocks', 3.5],
    ['share', 1.01],
    ['shift', -0.01],
    ['color', 1.01],
    ['seed', -1],
    ['seed', 1000],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader blocks, share, shift, color, then seed', () => {
    expect(numbers()).toEqual([12, 0.2, 0.15, 0.5, 0]);
    expect(
      numbers({ blocks: 5, share: 0.6, shift: 0.5, color: 1, seed: 9 }),
    ).toEqual([5, 0.6, 0.5, 1, 9]);
  });

  it('names nothing in its shader with a word WGSL keeps for itself', () => {
    expect(shader()).not.toMatch(/\b(let|var) (move|from|type|shared)\b/);
  });
});
