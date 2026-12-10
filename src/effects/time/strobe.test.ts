import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import strobe from './strobe';

const schema = settingsSchema(strobe.settings);
const defaults = () => defaultSettings(strobe.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (strobe.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(strobe, withChange(change));
}

describe('Strobe', () => {
  it('has its saved ID and version', () => {
    expect(strobe.id).toBe('time.strobe');
    expect(strobe.version).toBe(1);
    expect(strobe.family).toBe('time');
  });

  it('flashes four times over one Phase by default, on half the time, the clock standing still', () => {
    expect(defaults()).toEqual({
      flashes: 4,
      duty: 0.5,
      phase: 0,
      off: 'transparent',
      amount: 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['flashes', 1],
    ['flashes', 64],
    ['duty', 0],
    ['duty', 1],
    ['phase', 1],
    ['off', 'black'],
    ['amount', 0],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range or a choice',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['flashes', 0],
    ['flashes', 65],
    ['flashes', 1.5],
    ['duty', 1.01],
    ['phase', -0.01],
    ['phase', 1.01],
    ['off', 'white'],
    ['amount', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader Nothing as 0 and Black as 1', () => {
    expect(numbers()).toEqual([4, 0.5, 0, 0, 1]);
    expect(numbers({ flashes: 8, phase: 0.25, off: 'black' })).toEqual([
      8, 0.5, 0.25, 1, 1,
    ]);
  });

  it('is a plain effect of the Time family: it keeps no frame', () => {
    expect(strobe.kind).toBe('plain');
  });

  it('says it flashes, before anyone adds it', () => {
    expect(strobe.about).toContain('Flashes');
  });
});
