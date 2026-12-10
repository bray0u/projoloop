import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderFields,
  shaderNumbers,
  type SettingValue,
} from '../format';
import chromaKey from './chroma-key';

const schema = settingsSchema(chromaKey.settings);
const defaults = () => defaultSettings(chromaKey.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function plain() {
  if (chromaKey.kind !== 'plain') throw new Error('Not a plain effect.');
  return chromaKey;
}
const numbers = (change: Record<string, SettingValue> = {}) =>
  shaderNumbers(plain(), withChange(change));

describe('Chroma key', () => {
  it('has its saved ID and version', () => {
    expect(chromaKey.id).toBe('mask.chroma-key');
    expect(chromaKey.version).toBe(1);
    expect(chromaKey.family).toBe('mask');
  });

  it('keys pure green out by default', () => {
    expect(defaults()).toEqual({
      'key-color': [0, 1, 0],
      similarity: 0.4,
      softness: 0.1,
      spill: 0.5,
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it('sends white and black to the Brightness mask', () => {
    expect(chromaKey.about).toContain('Brightness mask');
  });

  it.each([
    ['key-color', [0, 0, 0]],
    ['key-color', [1, 1, 1]],
    ['similarity', 0],
    ['similarity', 1],
    ['softness', 1],
    ['spill', 0],
    ['spill', 1],
    ['amount', 0],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['key-color', [0, 1.01, 0]],
    ['key-color', 120],
    ['similarity', 1.01],
    ['softness', -0.01],
    ['spill', 1.01],
    ['amount', -0.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader the key color first, then its numbers', () => {
    expect(shaderFields(plain())[0]).toBe('key_color: vec4f,');
    expect(numbers()).toEqual([0, 1, 0, 1, 0.4, 0.1, 0.5, 1]);
    expect(
      numbers({ 'key-color': [0.2, 0.6, 0.3], similarity: 0.2, spill: 0 }),
    ).toEqual([0.2, 0.6, 0.3, 1, 0.2, 0.1, 0, 1]);
  });
});
