import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import cut from './cut';

const schema = settingsSchema(cut.settings);
const defaults = () => defaultSettings(cut.settings);
const accepts = (amount: SettingValue) => schema.safeParse({ amount }).success;

describe('Cut', () => {
  it('has its saved ID and version', () => {
    expect(cut.id).toBe('mask.cut');
    expect(cut.version).toBe(1);
    expect(cut.family).toBe('mask');
  });

  it('cuts fully by default, and starts with a Shape mask', () => {
    expect(defaults()).toEqual({ amount: 1 });
    expect(cut.startMasks).toEqual(['shape']);
  });

  it.each([0, 0.5, 1])('accepts Amount at %s', (amount) => {
    expect(accepts(amount)).toBe(true);
  });

  it.each([-0.01, 1.01])('refuses Amount at %s', (amount) => {
    expect(accepts(amount)).toBe(false);
  });

  it('gives its shader Amount as saved', () => {
    if (cut.kind !== 'plain') throw new Error('Not a plain effect.');
    expect(shaderNumbers(cut, { amount: 0.25 })).toEqual([0.25]);
  });
});
