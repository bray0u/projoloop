import { describe, expect, it } from 'vitest';
import {
  blendLevel,
  blendLight,
  defaultBlend,
  edgeBlendSchema,
  isBlended,
} from './edge-blend';

describe('blendLight', () => {
  it('runs from black at the outer edge to full light at the inner edge', () => {
    expect(blendLight(0, 2)).toBe(0);
    expect(blendLight(1, 2)).toBe(1);
    expect(blendLight(0.5, 2)).toBeCloseTo(0.5);
  });

  it('adds up to full light with the mirrored fade of a neighbor, for any power', () => {
    for (const power of [0.5, 1, 2, 3.7, 4]) {
      for (let step = 0; step <= 20; step += 1) {
        const t = step / 20;
        expect(blendLight(t, power) + blendLight(1 - t, power)).toBeCloseTo(1);
      }
    }
  });

  it('never gets darker toward the inner edge', () => {
    for (const power of [0.5, 2, 4]) {
      for (let step = 1; step <= 40; step += 1) {
        expect(blendLight(step / 40, power)).toBeGreaterThanOrEqual(
          blendLight((step - 1) / 40, power),
        );
      }
    }
  });

  it('bends with power: a higher power is darker before the middle', () => {
    expect(blendLight(0.25, 4)).toBeLessThan(blendLight(0.25, 1));
    expect(blendLight(0.25, 1)).toBeCloseTo(0.25);
  });
});

describe('blendLevel', () => {
  it('is the light itself at the screen gamma of 2.2', () => {
    expect(blendLevel(0.3, 2, 2.2)).toBeCloseTo(blendLight(0.3, 2));
  });

  it('lets more through for a lower gamma and less for a higher one', () => {
    expect(blendLevel(0.3, 2, 1)).toBeLessThan(blendLevel(0.3, 2, 2.2));
    expect(blendLevel(0.3, 2, 3)).toBeGreaterThan(blendLevel(0.3, 2, 2.2));
  });
});

describe('the blend of an output', () => {
  it('starts with every edge off and fits its schema', () => {
    const blend = defaultBlend();
    expect(edgeBlendSchema.parse(blend)).toEqual(blend);
    expect(isBlended(blend)).toBe(false);
  });

  it('counts as blended as soon as one edge has a width', () => {
    const blend = defaultBlend();
    blend.bottom.widthPx = 1;
    expect(isBlended(blend)).toBe(true);
    expect(isBlended(undefined)).toBe(false);
  });

  it('refuses a width or power out of range', () => {
    const wide = defaultBlend();
    wide.left.widthPx = 1001;
    expect(edgeBlendSchema.safeParse(wide).success).toBe(false);
    const sharp = defaultBlend();
    sharp.top.power = 0.4;
    expect(edgeBlendSchema.safeParse(sharp).success).toBe(false);
    const dim = defaultBlend();
    dim.gamma = 3.1;
    expect(edgeBlendSchema.safeParse(dim).success).toBe(false);
  });
});
