import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  settingsSchema,
  shaderNumbers,
  type SettingValue,
} from '../format';
import perspective from './perspective';

const schema = settingsSchema(perspective.settings);
const defaults = () => defaultSettings(perspective.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;
function numbers(change: Record<string, SettingValue> = {}): number[] {
  if (perspective.kind !== 'plain') throw new Error('Not a plain effect.');
  return shaderNumbers(perspective, withChange(change));
}

function mapped(map: number[], u: number, v: number): [number, number] {
  const [a, b, c, d, e, f, g, h] = map as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const w = g * u + h * v + 1;
  return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
}

function expectPoint(found: [number, number], x: number, y: number) {
  expect(found[0]).toBeCloseTo(x, 10);
  expect(found[1]).toBeCloseTo(y, 10);
}

describe('Perspective', () => {
  it('has its saved ID and version', () => {
    expect(perspective.id).toBe('transform.perspective');
    expect(perspective.version).toBe(1);
    expect(perspective.family).toBe('transform');
  });

  it('starts leaning left: the top left and bottom right corners pulled in', () => {
    expect(defaults()).toEqual({
      'top-left-x': 0.12,
      'top-left-y': 0,
      'top-right-x': 1,
      'top-right-y': 0,
      'bottom-right-x': 0.88,
      'bottom-right-y': 1,
      'bottom-left-x': 0,
      'bottom-left-y': 1,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it('is neutral with each corner on its own corner of the frame', () => {
    const neutral = numbers({ 'top-left-x': 0, 'bottom-right-x': 1 });
    expect(neutral.map((value) => value + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0]);
  });

  it.each(perspective.settings.map((setting) => setting.key))(
    'lets %s go one frame outside, no farther',
    (key) => {
      expect(accepts({ [key]: -1 })).toBe(true);
      expect(accepts({ [key]: 2 })).toBe(true);
      expect(accepts({ [key]: -1.01 })).toBe(false);
      expect(accepts({ [key]: 2.01 })).toBe(false);
    },
  );

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('sends each corner of the picture to its point', () => {
    const map = numbers({
      'top-left-x': 0.1,
      'top-left-y': 0.2,
      'top-right-x': 0.9,
      'top-right-y': 0,
      'bottom-right-x': 0.8,
      'bottom-right-y': 0.9,
      'bottom-left-x': 0.3,
      'bottom-left-y': 1.1,
    });
    expectPoint(mapped(map, 0, 0), 0.1, 0.2);
    expectPoint(mapped(map, 1, 0), 0.9, 0);
    expectPoint(mapped(map, 1, 1), 0.8, 0.9);
    expectPoint(mapped(map, 0, 1), 0.3, 1.1);
  });

  it('keeps straight lines even: a slanted frame has no vanishing point', () => {
    const map = numbers({
      'top-left-x': 0.2,
      'top-right-x': 1.2,
      'bottom-right-x': 1,
      'bottom-left-x': 0,
    });
    expect(map[6]).toBeCloseTo(0, 10);
    expect(map[7]).toBeCloseTo(0, 10);
    expectPoint(mapped(map, 0.5, 0.5), 0.6, 0.5);
  });

  it('narrows the far side of a trapezoid: its middle is not the middle', () => {
    const map = numbers({
      'top-left-x': 0.25,
      'top-right-x': 0.75,
      'bottom-right-x': 1,
    });
    const [x, y] = mapped(map, 0.5, 0.5);
    expect(x).toBeCloseTo(0.5, 10);
    expect(y).toBeCloseTo(1 / 3, 10);
  });

  it('flips the picture when the corners trade sides', () => {
    const map = numbers({
      'top-left-x': 1,
      'top-right-x': 0,
      'bottom-right-x': 0,
      'bottom-left-x': 1,
    });
    expectPoint(mapped(map, 0.25, 0.5), 0.75, 0.5);
  });

  it('gives finite numbers for four points on one line', () => {
    const map = numbers({
      'top-left-y': 0.5,
      'top-right-y': 0.5,
      'bottom-right-y': 0.5,
      'bottom-left-y': 0.5,
    });
    expect(map.every(Number.isFinite)).toBe(true);
    expect(map.slice(6).map((value) => value + 0)).toEqual([0, 0]);
  });
});
