import { describe, expect, it } from 'vitest';
import { BLEND_KINDS, BLEND_MODES, type BlendMode } from './blend';
import { blended, type Rgb } from './blend-formulas';

const close = (actual: Rgb, expected: Rgb) => {
  actual.forEach((value, index) => {
    expect(value).toBeCloseTo(expected[index] ?? NaN, 5);
  });
};

const gray = (value: number): Rgb => [value, value, value];

describe('blended', () => {
  it.each<[BlendMode, Rgb, Rgb, Rgb]>([
    ['normal', gray(0.2), gray(0.6), gray(0.6)],
    ['add', gray(0.2), gray(0.6), gray(0.8)],
    ['screen', gray(0.5), gray(0.5), gray(0.75)],
    ['lighten', [0.2, 0.8, 0.5], [0.6, 0.1, 0.5], [0.6, 0.8, 0.5]],
    ['multiply', gray(0.5), gray(0.4), gray(0.2)],
    ['darken', [0.2, 0.8, 0.5], [0.6, 0.1, 0.5], [0.2, 0.1, 0.5]],
    ['subtract', [0.6, 0.2, 0.5], gray(0.3), [0.3, 0, 0.2]],
    ['overlay', [0.25, 0.75, 0.5], gray(0.4), [0.2, 0.7, 0.4]],
    ['difference', [0.2, 0.9, 0.5], gray(0.6), [0.4, 0.3, 0.1]],
    ['exclusion', gray(0.5), gray(0.5), gray(0.5)],
    ['softLight', gray(0.25), gray(0.5), gray(0.25)],
    ['softLight', gray(0.25), gray(0.25), gray(0.15625)],
    ['softLight', gray(0.25), gray(0.75), gray(0.375)],
    ['softLight', gray(0.04), gray(1), gray(0.141824)],
    ['hardLight', gray(0.4), [0.25, 0.75, 0.5], [0.2, 0.7, 0.4]],
    ['colorDodge', gray(0.25), gray(0.5), gray(0.5)],
    ['colorDodge', gray(0.6), gray(0.5), gray(1)],
    ['colorDodge', gray(0), gray(1), gray(0)],
    ['colorBurn', gray(0.75), gray(0.5), gray(0.5)],
    ['colorBurn', gray(0.25), gray(0.5), gray(0)],
    ['colorBurn', gray(1), gray(0), gray(1)],
    ['colorBurn', gray(0.5), gray(0), gray(0)],
  ])('%s of %j and %j is %j', (mode, below, layer, expected) => {
    close(blended(mode, below, layer), expected);
  });

  const red: Rgb = [1, 0, 0];
  const blue: Rgb = [0, 0, 1];
  const shade = (color: Rgb) =>
    0.3 * color[0] + 0.59 * color[1] + 0.11 * color[2];

  it('Luminosity takes the layer’s shade and keeps the colors under it', () => {
    const result = blended('luminosity', red, gray(0.5));
    expect(shade(result)).toBeCloseTo(0.5, 5);
    expect(result[0]).toBeGreaterThan(result[1]);
    close(result, [1, 0.2857143, 0.2857143]);
  });

  it('Color takes the layer’s hue and saturation, the shade under it', () => {
    close(blended('color', gray(0.3), red), [1, 0, 0]);
    close(blended('color', gray(0.15), red), [0.5, 0, 0]);
  });

  it('Hue takes the layer’s hue with the saturation and shade under it', () => {
    close(blended('hue', gray(0.4), red), gray(0.4));
    const result = blended('hue', [0.5, 0, 0], blue);
    expect(shade(result)).toBeCloseTo(0.15, 5);
    expect(result[2]).toBeGreaterThan(result[0]);
    close(
      blended('hue', [0.5, 0.1, 0.1], [0.2, 0.4, 0.8]),
      [0.0973333, 0.2306667, 0.4973333],
    );
  });

  it('Saturation takes the layer’s saturation only', () => {
    close(blended('saturation', [0.5, 0, 0], gray(0.7)), gray(0.15));
    close(blended('saturation', gray(0.4), red), gray(0.4));
  });

  const inRange: Rgb[] = [gray(0), gray(1), gray(0.5), red, [0.2, 0.9, 0]];
  const overWhite: Rgb[] = [gray(3), [4, 0, 0], [0, 2.5, 1]];
  const pairs = (colors: Rgb[]) =>
    colors.flatMap((below) => colors.map((layer) => [below, layer] as const));

  it.each(BLEND_MODES)(
    '%s gives a color from 0 to 1 on black, white, gray and colors',
    (mode) => {
      for (const [below, layer] of pairs(inRange))
        for (const value of blended(mode, below, layer)) {
          expect(value).toBeGreaterThanOrEqual(-1e-9);
          if (mode !== 'add') expect(value).toBeLessThanOrEqual(1 + 1e-9);
        }
    },
  );

  it.each(BLEND_MODES)('%s stays finite over white', (mode) => {
    for (const [below, layer] of pairs([...inRange, ...overWhite]))
      for (const value of blended(mode, below, layer))
        expect(Number.isFinite(value)).toBe(true);
  });

  it('keeps a color over white in the modes outside the Color kind', () => {
    close(blended('normal', gray(0), gray(3)), gray(3));
    close(blended('screen', gray(2), gray(0)), gray(2));
    close(blended('colorDodge', gray(2), gray(0)), gray(2));
    close(blended('colorBurn', gray(2), gray(1)), gray(2));
    close(blended('softLight', gray(2), gray(0.5)), gray(2));
  });

  it('keeps the Color kind inside 0 to 1', () => {
    for (const mode of ['hue', 'saturation', 'color', 'luminosity'] as const)
      for (const value of blended(mode, gray(3), [4, 0, 0]))
        expect(value).toBeLessThanOrEqual(1);
  });
});

describe('BLEND_KINDS', () => {
  it('holds every mode once', () => {
    const shown = BLEND_KINDS.flatMap(({ modes }) => modes);
    expect([...shown].sort()).toEqual([...BLEND_MODES].sort());
  });
});
