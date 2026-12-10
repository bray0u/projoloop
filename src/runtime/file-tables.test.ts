import { describe, expect, it } from 'vitest';
import { domainFloats, halves, toHalf } from './file-tables';

describe('half floats', () => {
  it('writes the usual numbers exactly', () => {
    expect(toHalf(0)).toBe(0);
    expect(toHalf(1)).toBe(0x3c00);
    expect(toHalf(0.5)).toBe(0x3800);
    expect(toHalf(-2)).toBe(0xc000);
    expect(toHalf(65504)).toBe(0x7bff);
  });

  it('rounds to the nearest, carrying into the exponent', () => {
    expect(toHalf(1 / 3)).toBe(0x3555);
    expect(toHalf(1.99999)).toBe(0x4000);
  });

  it('keeps tiny numbers as subnormals, and the too large as infinity', () => {
    expect(toHalf(2 ** -24)).toBe(0x0001);
    expect(toHalf(2 ** -15)).toBe(0x0200);
    expect(toHalf(2 ** -30)).toBe(0);
    expect(toHalf(-(2 ** -30))).toBe(0x8000);
    expect(toHalf(1e6)).toBe(0x7c00);
    expect(toHalf(-1e6)).toBe(0xfc00);
  });

  it('gives infinity, not a NaN, just past the largest half with mantissa bits set', () => {
    expect(toHalf(70_000)).toBe(0x7c00);
  });

  it('rounds three quarters of the smallest subnormal up to it', () => {
    expect(toHalf(1.5 * 2 ** -25)).toBe(0x0001);
  });
});

describe('a table for the GPU', () => {
  it('gives each entry an alpha of 1', () => {
    expect([...halves(new Float32Array([0, 0.5, 1, 1, 0.5, 0]))]).toEqual([
      0, 0x3800, 0x3c00, 0x3c00, 0x3c00, 0x3800, 0, 0x3c00,
    ]);
  });

  it('gives its domain and size, ready; none: not ready', () => {
    const table = {
      size: 3,
      values: new Float32Array(81),
      min: [0, 0.1, 0] as const,
      max: [1, 1, 2] as const,
    };
    expect([...domainFloats(table)]).toEqual([
      0,
      expect.closeTo(0.1),
      0,
      3,
      1,
      1,
      2,
      1,
    ]);
    expect([...domainFloats(undefined)]).toEqual([0, 0, 0, 2, 1, 1, 1, 0]);
  });
});
