import { describe, expect, it } from 'vitest';
import {
  defaultMaskSettings,
  keptPerFrame,
  maskFields,
  maskKeepSlot,
  maskNumbers,
  maskSettingsSchema,
  maskUniformFloats,
  type MaskFile,
} from './index';
import stripes from './test-stripes';
import brightness from '../picture/brightness';

const DEFAULTS = {
  count: 8,
  'turn-angle': 90,
  moving: false,
  edge: 'soft',
  tint: [1, 0.5, 0],
};

describe('a mask file', () => {
  it('gives every setting its default, in order, each color its own copy', () => {
    const defaults = defaultMaskSettings(stripes.settings);
    expect(defaults).toEqual(DEFAULTS);
    expect(Object.keys(defaults)).toEqual(Object.keys(DEFAULTS));
    (defaults.tint as number[])[0] = 0;
    expect(defaultMaskSettings(stripes.settings).tint).toEqual([1, 0.5, 0]);
  });

  it('accepts its saved settings', () => {
    const schema = maskSettingsSchema(stripes.settings);
    expect(schema.safeParse(DEFAULTS).success).toBe(true);
  });

  it.each([
    ['count', 0],
    ['count', 2.5],
    ['moving', 1],
    ['edge', 'round'],
    ['tint', [1, 0.5]],
    ['tint', [1, 0.5, 1.5]],
    ['tint', '#ff8800'],
    ['extra', 1],
  ])('refuses %s saved as %j', (key, value) => {
    const schema = maskSettingsSchema(stripes.settings);
    expect(schema.safeParse({ ...DEFAULTS, [key]: value }).success).toBe(false);
  });

  it('refuses saved settings with one missing', () => {
    const rest: Record<string, unknown> = { ...DEFAULTS };
    delete rest.count;
    expect(maskSettingsSchema(stripes.settings).safeParse(rest).success).toBe(
      false,
    );
  });

  it('declares its struct: colors, then the others, then Feather', () => {
    expect(maskFields(stripes)).toEqual([
      'tint: vec4f,',
      'count: f32,',
      'turn_angle: f32,',
      'moving: f32,',
      'edge: f32,',
      'feather: f32,',
    ]);
  });

  it('packs its numbers as its struct holds them', () => {
    expect(maskUniformFloats(stripes)).toBe(12);
    const numbers = maskNumbers(
      stripes,
      { ...DEFAULTS, moving: true, 'turn-angle': 180 } as never,
      0.25,
    );
    expect(
      [...numbers].map((value) => Math.round(value * 1000) / 1000),
    ).toEqual([1, 0.5, 0, 1, 8, 3.142, 1, 1, 0.25, 0, 0, 0]);
  });

  it('packs two colors in order, then Feather alone', () => {
    const twoColors: MaskFile = {
      ...stripes,
      settings: [
        { kind: 'color', key: 'inner', label: 'Inner', default: [1, 0, 0] },
        { kind: 'color', key: 'outer', label: 'Outer', default: [0, 0, 1] },
      ],
    };
    delete twoColors.pack;
    expect(maskFields(twoColors)).toEqual([
      'inner: vec4f,',
      'outer: vec4f,',
      'feather: f32,',
    ]);
    expect(maskUniformFloats(twoColors)).toBe(12);
    const values = { inner: [0.25, 0.5, 0.75], outer: [0, 0, 1] };
    expect([...maskNumbers(twoColors, values as never, 0.5)]).toEqual([
      0.25, 0.5, 0.75, 1, 0, 0, 1, 1, 0.5, 0, 0, 0,
    ]);
  });

  it('packs a mask without colors or `pack`, a choice as its index', () => {
    expect(maskUniformFloats(brightness)).toBe(4);
    expect([
      ...maskNumbers(brightness, { threshold: 0.5, softness: 0.25 }, 1),
    ]).toEqual([0.5, 0.25, 1, 0]);
    const hard: MaskFile = { ...stripes };
    delete hard.pack;
    expect(
      [...maskNumbers(hard, { ...DEFAULTS, edge: 'hard' } as never, 0)].slice(
        4,
        8,
      ),
    ).toEqual([8, 90, 0, 0]);
  });
});

describe('a mask that remembers', () => {
  const holding: MaskFile = {
    ...brightness,
    remembers: { holdSeconds: (values) => Number(values.softness) },
  };

  it('declares the share it keeps after Feather, and packs room for it', () => {
    expect(maskFields(holding).slice(-2)).toEqual([
      'feather: f32,',
      'keep: f32,',
    ]);
    expect(maskUniformFloats(holding)).toBe(4);
    expect(maskKeepSlot(holding)).toBe(3);
    expect([
      ...maskNumbers(holding, { threshold: 0.5, softness: 0.25 }, 1),
    ]).toEqual([0.5, 0.25, 1, 0]);
  });

  it('gives no slot to a mask that does not remember, nor room for one', () => {
    expect(maskKeepSlot(brightness)).toBeUndefined();
    const threeNumbers: MaskFile = {
      ...brightness,
      settings: [
        ...brightness.settings,
        {
          kind: 'number',
          key: 'third',
          label: 'Third',
          range: { min: 0, max: 1 },
          default: 0,
        },
      ],
    };
    expect(maskUniformFloats(threeNumbers)).toBe(4);
  });

  it('puts the share kept after the colors and the other numbers', () => {
    const colored: MaskFile = {
      ...stripes,
      remembers: { holdSeconds: () => 1 },
    };
    expect(maskKeepSlot(colored)).toBe(9);
    expect(maskFields(colored)).toEqual([
      'tint: vec4f,',
      'count: f32,',
      'turn_angle: f32,',
      'moving: f32,',
      'edge: f32,',
      'feather: f32,',
      'keep: f32,',
    ]);
  });
});

describe('the share of its memory a mask keeps each frame', () => {
  const trailAfter = (holdSeconds: number, frames: readonly number[]) =>
    frames.reduce(
      (left, seconds) => left * keptPerFrame(holdSeconds, seconds),
      1,
    );
  const even = (fps: number, seconds: number) =>
    Array.from({ length: Math.round(fps * seconds) }, () => 1 / fps);

  it.each([30, 60, 144])('leaves a hundredth after Hold at %i fps', (fps) => {
    expect(trailAfter(0.5, even(fps, 0.5))).toBeCloseTo(0.01, 10);
  });

  it('leaves 1 % after Hold when frames run late', () => {
    expect(trailAfter(0.5, [1 / 60, 0.1, 1 / 30, 0.2, 0.15])).toBeCloseTo(
      0.01,
      10,
    );
  });

  it('leaves the same at 30 and 60 fps halfway through', () => {
    expect(trailAfter(2, even(30, 1))).toBeCloseTo(
      trailAfter(2, even(60, 1)),
      10,
    );
    expect(trailAfter(2, even(60, 1))).toBeCloseTo(0.1, 10);
  });

  it('keeps nothing with no Hold, and all of it in no time', () => {
    expect(keptPerFrame(0, 1 / 60)).toBe(0);
    expect(keptPerFrame(0, 0)).toBe(0);
    expect(keptPerFrame(1, 0)).toBe(1);
  });
});

describe('packed mask numbers, closely', () => {
  it('keeps a 0 its `pack` gives', () => {
    const zero: MaskFile = { ...stripes, pack: () => ({ count: 0 }) };
    expect(maskNumbers(zero, DEFAULTS as never, 0)[4]).toBe(0);
  });
});
