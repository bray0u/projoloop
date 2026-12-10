import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  keptPerFrame,
  maskKeepSlot,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import movement from './movement';

const schema = maskSettingsSchema(movement.settings);
const defaults = () => defaultMaskSettings(movement.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) =>
  [...maskNumbers(movement, withChange(change), feather)].map(
    (value) => Math.round(value * 1e6) / 1e6,
  );

describe('the Movement mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(movement.id).toBe('movement');
    expect(movement.version).toBe(1);
    expect(movement.family).toBe('picture');
    expect(movement.feather).toBe('blur');
  });

  it('remembers the frame before, for its Hold in seconds', () => {
    expect(movement.remembers?.holdSeconds(withChange({ hold: 2.5 }))).toBe(
      2.5,
    );
    expect(movement.mask).toContain('textureLoad(past, point.pixel, 0)');
  });

  it('takes a clear change by default, and holds it about a third of a second', () => {
    expect(defaults()).toEqual({ threshold: 0.1, softness: 0.1, hold: 0.35 });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it('says Hold in seconds, on a log curve', () => {
    const hold = movement.settings.find((setting) => setting.key === 'hold');
    expect(hold).toMatchObject({
      label: 'Hold (s)',
      range: { min: 0, max: 10 },
      curve: 'log',
    });
    expect(hold).not.toHaveProperty('show');
  });

  it('keeps about 80 % a frame at 60 fps by default, as Hold 80 % did', () => {
    expect(keptPerFrame(defaults().hold as number, 1 / 60)).toBeCloseTo(0.8, 2);
  });

  it.each([
    ['threshold', 0],
    ['threshold', 1],
    ['softness', 0],
    ['softness', 1],
    ['hold', 0],
    ['hold', 10],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['threshold', -0.01],
    ['threshold', 1.01],
    ['softness', 1.01],
    ['hold', -0.01],
    ['hold', 10.01],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('gives its shader threshold, softness, hold, Feather, then room for the share kept', () => {
    expect(numbers()).toEqual([0.1, 0.1, 0.35, 0, 0, 0, 0, 0]);
    expect(numbers({ threshold: 0.5, hold: 1 }, 0.25)).toEqual([
      0.5, 0.1, 1, 0.25, 0, 0, 0, 0,
    ]);
    expect(maskKeepSlot(movement)).toBe(4);
  });

  it('holds a moved part by the share of its mask kept this frame, never below what moves now', () => {
    expect(movement.mask).toContain(
      'return max(moved, before.a * settings.keep);',
    );
  });
});
