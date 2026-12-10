import { describe, expect, it } from 'vitest';
import {
  colorSchema,
  gradientSchema,
  toLinearPremultiplied,
  vector2Schema,
} from './values';

describe('colorSchema', () => {
  it('accepts four components from 0 to 1', () => {
    expect(colorSchema.parse([0, 0.5, 1, 1])).toEqual([0, 0.5, 1, 1]);
  });

  it.each([
    ['three components', [0, 0, 0]],
    ['five components', [0, 0, 0, 1, 1]],
    ['a component above 1', [0, 0, 1.01, 1]],
    ['a component below 0', [-0.01, 0, 0, 1]],
    ['a non-number', [0, 0, '0', 1]],
    ['not a number at all', [0, 0, Number.NaN, 1]],
  ])('rejects %s instead of clamping', (_label, value) => {
    expect(colorSchema.safeParse(value).success).toBe(false);
  });
});

describe('vector2Schema', () => {
  it('accepts two finite numbers', () => {
    expect(vector2Schema.parse([0.25, -3])).toEqual([0.25, -3]);
  });

  it.each([[[1]], [[1, 2, 3]], [[1, Number.POSITIVE_INFINITY]]])(
    'rejects %j',
    (value) => {
      expect(vector2Schema.safeParse(value).success).toBe(false);
    },
  );
});

describe('gradientSchema', () => {
  const black = [0, 0, 0, 1];
  const white = [1, 1, 1, 1];
  const stops = (...positions: number[]) =>
    positions.map((position, i) => ({
      id: `s${String(i + 1)}`,
      position,
      color: white,
    }));

  it('accepts ordered stops, including two at one position (a hard edge)', () => {
    const value = [
      { id: 's1', position: 0, color: black },
      { id: 's2', position: 0.5, color: white },
      { id: 's3', position: 0.5, color: black },
      { id: 's4', position: 1, color: white },
    ];
    expect(gradientSchema.parse(value)).toEqual(value);
  });

  it('accepts 2 and 16 stops and rejects 1 and 17', () => {
    const spread = (count: number) =>
      stops(...Array.from({ length: count }, (_, i) => i / 16));
    expect(gradientSchema.safeParse(spread(2)).success).toBe(true);
    expect(gradientSchema.safeParse(spread(16)).success).toBe(true);
    expect(gradientSchema.safeParse(spread(1)).success).toBe(false);
    expect(gradientSchema.safeParse(spread(17)).success).toBe(false);
  });

  it('rejects stops whose positions decrease', () => {
    const result = gradientSchema.safeParse(stops(0, 0.6, 0.5));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      'Gradient stop positions must not decrease.',
    );
  });

  it.each(['s0', 'x1', 1])('rejects a stop ID %s', (id) => {
    const [first, second] = stops(0, 1);
    expect(gradientSchema.safeParse([{ ...first, id }, second]).success).toBe(
      false,
    );
  });

  it('rejects two stops with one ID', () => {
    const [first, second] = stops(0, 1);
    expect(
      gradientSchema.safeParse([first, { ...second, id: 's1' }]).success,
    ).toBe(false);
  });

  it.each([-0.1, 1.1])('rejects a stop at position %d', (position) => {
    expect(gradientSchema.safeParse(stops(0, position)).success).toBe(false);
  });

  it('rejects an unknown stop field', () => {
    const value = [
      { id: 's1', position: 0, color: black, label: 'x' },
      { id: 's2', position: 1, color: white },
    ];
    expect(gradientSchema.safeParse(value).success).toBe(false);
  });
});

describe('toLinearPremultiplied', () => {
  const close = (actual: number[], expected: number[]) => {
    actual.forEach((value, i) => {
      expect(value).toBeCloseTo(expected[i] ?? Number.NaN, 5);
    });
    expect(actual).toHaveLength(expected.length);
  };

  it('keeps black and white where they are', () => {
    close(toLinearPremultiplied([0, 0, 0, 1]), [0, 0, 0, 1]);
    close(toLinearPremultiplied([1, 1, 1, 1]), [1, 1, 1, 1]);
  });

  it('decodes sRGB to linear light, on both sides of the curve knee', () => {
    close(toLinearPremultiplied([0.04045, 0.02, 0.5, 1]), [
      0.04045 / 12.92,
      0.02 / 12.92,
      0.21404,
      1,
    ]);
    close(
      toLinearPremultiplied([0.05, 0.05, 0.05, 1]),
      [0.00394, 0.00394, 0.00394, 1],
    );
  });

  it('multiplies the linear color by its alpha and keeps the alpha', () => {
    close(toLinearPremultiplied([1, 0.5, 0, 0.5]), [0.5, 0.10702, 0, 0.5]);
    close(toLinearPremultiplied([1, 1, 1, 0]), [0, 0, 0, 0]);
  });
});
