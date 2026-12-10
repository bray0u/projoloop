import { describe, expect, it } from 'vitest';
import { BLEND_MODES } from '../../../domain/blend';
import { blendPixels } from './blend-pictures';

const WIDTH = 96;
const HEIGHT = 28;

const pixel = (pixels: Uint8ClampedArray, x: number, y: number) => {
  const at = (y * WIDTH + x) * 4;
  return [...pixels.slice(at, at + 4)];
};

describe('blendPixels', () => {
  const normal = blendPixels('normal', WIDTH, HEIGHT);

  it('shows a disc’s own color at its middle with Normal', () => {
    expect(pixel(normal, WIDTH / 2, HEIGHT / 2)).toEqual([128, 128, 128, 255]);
  });

  it('shows the under picture where no disc covers it', () => {
    const [red = 0, green = 0, blue = 0] = pixel(normal, 0, 0);
    expect(red).toBe(255);
    expect(Math.max(green, blue)).toBeLessThan(16);
    expect(pixel(normal, 0, HEIGHT - 1)[0]).toBeLessThan(16);
    expect(pixel(normal, WIDTH - 1, HEIGHT - 1)[0]).toBeGreaterThan(250);
  });

  it('gives each mode its own picture', () => {
    const pictures = new Set(
      BLEND_MODES.map((mode) => blendPixels(mode, WIDTH, HEIGHT).join()),
    );
    expect(pictures.size).toBe(BLEND_MODES.length);
  });

  it('shows the color ramp’s hues across the top: green at a third, blue at two thirds', () => {
    const at = (fraction: number) =>
      pixel(normal, Math.floor(fraction * WIDTH), 0).slice(0, 3);
    expect(at(1 / 3)).toEqual([0, 255, expect.any(Number) as number]);
    expect(at(1 / 3)[2]).toBeLessThan(40);
    expect(at(2 / 3)[2]).toBe(255);
    expect(Math.max(...at(2 / 3).slice(0, 2))).toBeLessThan(40);
  });

  it('draws a disc solid to half its radius, then fades it out', () => {
    const row = HEIGHT / 2;
    const middle = WIDTH / 2;
    const radius = 0.4 * HEIGHT;
    expect(pixel(normal, middle + Math.floor(radius / 2) - 1, row)).toEqual(
      pixel(normal, middle, row),
    );
    const edge = pixel(
      normal,
      middle + Math.round(0.8 * radius),
      HEIGHT / 2 + 3,
    );
    const ramp = pixel(normal, middle + Math.round(radius) + 2, HEIGHT / 2 + 3);
    const disc = pixel(normal, middle, HEIGHT / 2 + 3);
    expect(edge[0]).toBeGreaterThan(disc[0] ?? 255);
    expect(edge[0]).toBeLessThan(ramp[0] ?? 0);
  });

  it('keeps the pictures the user picked on the BlendPicker board: change the pin on purpose only', () => {
    let hash = 2166136261;
    for (const byte of blendPixels('screen', WIDTH, HEIGHT))
      hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    expect(hash).toMatchInlineSnapshot(`2105790989`);
  });
});
