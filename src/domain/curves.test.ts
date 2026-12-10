import { describe, expect, it } from 'vitest';
import { fromLevel, shiftedBy, toLevel } from './curves';

const pixelate = { min: 0.001, max: 0.5 };
const blur = { min: 0, max: 0.1 };
const opacity = { min: 0, max: 1 };

describe('a setting’s curve', () => {
  it('is today’s even mapping when Linear or none', () => {
    for (const curve of [undefined, 'linear'] as const) {
      expect(fromLevel(0.25, opacity, curve)).toBe(0.25);
      expect(toLevel(3.5, { min: 2, max: 6 }, curve)).toBe(0.375);
      expect(shiftedBy(0.2, 0.1, opacity, curve)).toBeCloseTo(0.3, 12);
    }
  });

  it('multiplies the value by the same amount at each step when Log', () => {
    const step = 500 ** 0.1;
    expect(
      fromLevel(0.1, pixelate, 'log') / fromLevel(0, pixelate, 'log'),
    ).toBeCloseTo(step, 9);
    expect(
      fromLevel(0.9, pixelate, 'log') / fromLevel(0.8, pixelate, 'log'),
    ).toBeCloseTo(step, 9);
    expect(fromLevel(0.5, pixelate, 'log')).toBeCloseTo(Math.sqrt(0.0005), 12);
  });

  it('keeps both ends exact, and a range that starts at 0 reaches 0', () => {
    for (const range of [pixelate, blur]) {
      expect(fromLevel(0, range, 'log')).toBe(range.min);
      expect(fromLevel(1, range, 'log')).toBe(range.max);
      expect(toLevel(range.min, range, 'log')).toBe(0);
      expect(toLevel(range.max, range, 'log')).toBe(1);
    }
    expect(fromLevel(0.5, blur, 'log')).toBeLessThan(0.005);
  });

  it('goes there and back for every level', () => {
    for (const range of [pixelate, blur, opacity]) {
      for (const curve of [undefined, 'log'] as const) {
        for (let level = 0; level <= 1; level += 0.05) {
          expect(
            toLevel(fromLevel(level, range, curve), range, curve),
          ).toBeCloseTo(level, 9);
        }
      }
    }
  });

  it('moves a Log value by a share of the slider, not of the range', () => {
    const from = fromLevel(0.3, pixelate, 'log');
    const span = pixelate.max - pixelate.min;
    expect(shiftedBy(from, span * 0.1, pixelate, 'log')).toBeCloseTo(
      fromLevel(0.4, pixelate, 'log'),
      12,
    );
    expect(shiftedBy(from, -span * 0.1, pixelate, 'log')).toBeCloseTo(
      fromLevel(0.2, pixelate, 'log'),
      12,
    );
  });
});

describe('curve values inside the range', () => {
  it('spreads a Log range from 0 over a thousand smallest steps', () => {
    const step = 0.1 / 999;
    expect(fromLevel(0.5, blur, 'log')).toBeCloseTo(
      -step + step * Math.sqrt(1000),
      12,
    );
  });

  it('gives the top end exactly, with no rounding', () => {
    expect(fromLevel(1, { min: 0.3, max: 0.9 }, undefined)).toBe(0.9);
  });
});
