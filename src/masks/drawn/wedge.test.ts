import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  maskNumbers,
  maskSettingsSchema,
  type MaskValue,
} from '../format';
import wedge from './wedge';

const schema = maskSettingsSchema(wedge.settings);
const defaults = () => defaultMaskSettings(wedge.settings);
const withChange = (change: Record<string, MaskValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, MaskValue>) =>
  schema.safeParse(withChange(change)).success;
const numbers = (change: Record<string, MaskValue> = {}, feather = 0) => [
  ...maskNumbers(wedge, withChange(change), feather),
];

describe('the Wedge mask kind', () => {
  it('has its saved ID, the file name alone, and its family', () => {
    expect(wedge.id).toBe('wedge');
    expect(wedge.version).toBe(1);
    expect(wedge.family).toBe('drawn');
    expect(wedge.feather).toBe('own');
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('opens a quarter of the turn from the top, around the middle, by default', () => {
    expect(defaults()).toEqual({
      'center-x': 0.5,
      'center-y': 0.5,
      start: 0,
      sweep: 0.25,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['center-x', 0],
    ['center-x', 1],
    ['center-y', 1],
    ['start', -360],
    ['start', 360],
    ['sweep', 0],
    ['sweep', 1],
  ] as [string, MaskValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['center-x', -0.01],
    ['center-y', 1.01],
    ['start', -361],
    ['start', 361],
    ['sweep', -0.01],
    ['sweep', 1.01],
  ] as [string, MaskValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('gives its shader Start as a part of one turn, then Feather', () => {
    expect(numbers()).toEqual([0.5, 0.5, 0, 0.25, 0, 0, 0, 0]);
    expect(numbers({ start: 90, sweep: 0.75 }, 1)).toEqual([
      0.5, 0.5, 0.25, 0.75, 1, 0, 0, 0,
    ]);
    expect(numbers({ start: -360 })[2]).toBe(-1);
  });

  it('is the whole frame at a full sweep, with no seam', () => {
    expect(wedge.mask).toContain('if (settings.sweep >= 1) { return 1; }');
  });
});
