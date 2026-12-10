import { describe, expect, it } from 'vitest';
import type { Picture } from './fidelity';
import {
  blurReference,
  bellBlur,
  cropOf,
  fromLinear,
  glowReference,
  lowPass,
  toLinear,
  type Crop,
} from './reference';

function pictureOf(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number],
): Picture {
  const bgra = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [red, green, blue] = color(x, y);
      bgra.set([blue, green, red, 255], (y * width + x) * 4);
    }
  return { width, height, bgra };
}

const rgbAt = (picture: Picture, x: number, y: number) => {
  const at = (y * picture.width + x) * 4;
  return [picture.bgra[at + 2], picture.bgra[at + 1], picture.bgra[at]];
};

const whole = (width: number, height: number): Crop => ({
  x: 0,
  y: 0,
  width,
  height,
});

describe('linear light', () => {
  it('brings every 8-bit value back as it was', () => {
    const picture = pictureOf(256, 1, (x) => [x, 255 - x, (x * 7) % 256]);
    expect(fromLinear(toLinear(picture), 256, 1).bgra).toEqual(picture.bgra);
  });

  it('uses the sRGB curve: 128 is about a fifth of the light', () => {
    const [red] = toLinear(pictureOf(1, 1, () => [128, 0, 255]));
    expect(red).toBeCloseTo(0.2158605, 6);
  });
});

describe('cropOf', () => {
  it('keeps the pixels inside the crop', () => {
    const picture = pictureOf(5, 4, (x, y) => [x, y, 9]);
    const part = cropOf(picture, { x: 1, y: 2, width: 3, height: 2 });
    expect(part.width).toBe(3);
    expect(part.height).toBe(2);
    expect(rgbAt(part, 0, 0)).toEqual([1, 2, 9]);
    expect(rgbAt(part, 2, 1)).toEqual([3, 3, 9]);
  });
});

describe('bellBlur', () => {
  const spot = (size: number, point: number, sigma: number) => {
    const rgb = new Float64Array(size * size * 3);
    rgb[(point * size + point) * 3] = 1;
    return bellBlur(rgb, size, size, whole(size, size), sigma);
  };
  const redAt = (out: Float64Array, size: number, x: number, y: number) =>
    out[(y * size + x) * 3] ?? Number.NaN;

  it('keeps a flat picture flat', () => {
    const rgb = new Float64Array(12 * 10 * 3).fill(0.3);
    const out = bellBlur(rgb, 12, 10, whole(12, 10), 2);
    for (const value of out) expect(value).toBeCloseTo(0.3, 12);
  });

  it('spreads a point as a bell, on past twice its width', () => {
    const out = spot(31, 15, 3);
    const center = redAt(out, 31, 15, 15);
    const bell = (distance2: number) => Math.exp(-distance2 / 18);
    expect(redAt(out, 31, 21, 15) / center).toBeCloseTo(bell(36), 12);
    expect(redAt(out, 31, 15, 9) / center).toBeCloseTo(bell(36), 12);
    expect(redAt(out, 31, 18, 19) / center).toBeCloseTo(bell(25), 12);
    expect(redAt(out, 31, 22, 15) / center).toBeCloseTo(bell(49), 12);
    expect(redAt(out, 31, 20, 20) / center).toBeCloseTo(bell(50), 12);
  });

  it('keeps the light: the spread adds up to the point', () => {
    const out = spot(41, 20, 3);
    let total = 0;
    for (let i = 0; i < out.length; i += 3) total += out[i] ?? 0;
    expect(total).toBeCloseTo(1, 6);
  });

  it('reads past the edge as the edge pixel', () => {
    const rgb = new Float64Array(9 * 9 * 3);
    for (let y = 0; y < 9; y++) rgb[y * 9 * 3] = 1;
    const out = bellBlur(rgb, 9, 9, whole(9, 9), 1);
    expect(redAt(out, 9, 0, 4)).toBeGreaterThan(redAt(out, 9, 1, 4));
    expect(redAt(out, 9, 0, 4)).toBeGreaterThan(0.5);
  });

  it('cuts the bell off where the light left out is under half a byte step', () => {
    const size = 201;
    const sigma = 4;
    const halfByteStep = 1 / 510;
    const step = (x: number) => (x < 100 ? 0 : 1);
    const rgb = new Float64Array(size * 3);
    for (let x = 0; x < size; x++) rgb.fill(step(x), x * 3, x * 3 + 3);
    const out = bellBlur(rgb, size, 1, whole(size, 1), sigma);
    const far = 12 * sigma;
    const bell = Array.from({ length: 2 * far + 1 }, (_, i) =>
      Math.exp(-((i - far) ** 2) / (2 * sigma * sigma)),
    );
    const total = bell.reduce((sum, weight) => sum + weight, 0);
    const uncut = (x: number) =>
      bell.reduce(
        (sum, weight, i) =>
          sum + weight * step(Math.min(size - 1, Math.max(0, x + i - far))),
        0,
      ) / total;
    for (let x = 0; x < size; x++)
      expect(Math.abs(redAt(out, size, x, 0) - uncut(x))).toBeLessThan(
        halfByteStep,
      );
  });

  it('works out only the crop, with the same values', () => {
    const rgb = new Float64Array(15 * 15 * 3);
    rgb[(7 * 15 + 7) * 3] = 1;
    rgb[(1 * 15 + 12) * 3 + 1] = 1;
    const all = bellBlur(rgb, 15, 15, whole(15, 15), 1.5);
    const part = bellBlur(
      rgb,
      15,
      15,
      { x: 3, y: 2, width: 6, height: 7 },
      1.5,
    );
    expect(part).toHaveLength(6 * 7 * 3);
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 6; x++)
        for (let c = 0; c < 3; c++)
          expect(part[(y * 6 + x) * 3 + c]).toBeCloseTo(
            all[((y + 2) * 15 + x + 3) * 3 + c] ?? Number.NaN,
            12,
          );
  });
});

describe('blurReference', () => {
  const picture = pictureOf(30, 30, (x, y) =>
    (x - 15) ** 2 + (y - 15) ** 2 < 25 ? [255, 255, 255] : [0, 0, 0],
  );
  const crop = { x: 5, y: 5, width: 20, height: 20 };

  it('gives the picture back at Amount 0', () => {
    expect(blurReference(picture, crop, { radiusPx: 6, amount: 0 })).toEqual(
      cropOf(picture, crop),
    );
  });

  it('softens an edge in linear light at full Amount', () => {
    const out = blurReference(picture, crop, { radiusPx: 6, amount: 1 });
    const [edge] = rgbAt(out, 15, 10);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(255);
    const half = blurReference(picture, crop, { radiusPx: 6, amount: 0.5 });
    const [far] = rgbAt(half, 16, 10);
    const [farFull] = rgbAt(out, 16, 10);
    expect(farFull).toBeGreaterThan(0);
    expect(far).toBeGreaterThan((farFull ?? 0) / 2);
  });

  it('spreads a line as a bell half the radius wide', () => {
    const line = pictureOf(40, 9, (x) =>
      x === 20 ? [255, 255, 255] : [0, 0, 0],
    );
    const out = blurReference(line, whole(40, 9), { radiusPx: 6, amount: 1 });
    const lightAt = (x: number) => lightOf(rgbAt(out, x, 4)[0] ?? 0);
    const peak = 1 / (Math.sqrt(2 * Math.PI) * 3);
    expect(lightAt(20)).toBeCloseTo(peak, 2);
    expect(lightAt(23)).toBeCloseTo(peak * Math.exp(-1 / 2), 2);
  });

  it('keeps a flat picture as it is at any Amount', () => {
    const flat = pictureOf(20, 20, () => [180, 90, 30]);
    for (const amount of [0.5, 1])
      expect(
        blurReference(flat, whole(20, 20), { radiusPx: 4, amount }),
      ).toEqual(flat);
  });
});

const lightOf = (value: number) => ((value / 255 + 0.055) / 1.055) ** 2.4;
const valueOf = (light: number) =>
  Math.round((1.055 * light ** (1 / 2.4) - 0.055) * 255);

describe('glowReference', () => {
  const settings = {
    radiusPx: 5,
    threshold: 0.6,
    softness: 0.2,
    intensity: 1,
    original: 1,
  };
  const dim = pictureOf(24, 24, () => [60, 60, 60]);
  const lit = pictureOf(24, 24, (x, y) =>
    x === 12 && y === 12 ? [255, 255, 255] : [20, 20, 20],
  );
  const crop = whole(24, 24);

  it('adds nothing under the threshold', () => {
    expect(glowReference(dim, crop, settings)).toEqual(dim);
  });

  it('adds light around a bright point, fading with the distance', () => {
    const out = glowReference(lit, crop, settings);
    const near = rgbAt(out, 14, 12)[0] ?? 0;
    const far = rgbAt(out, 18, 12)[0] ?? 0;
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(20);
    expect(rgbAt(out, 23, 23)[0]).toBe(20);
  });

  it('keeps less of the picture with a lower Original', () => {
    const out = glowReference(dim, crop, { ...settings, original: 0.5 });
    expect(rgbAt(out, 3, 3)[0]).toBeLessThan(60);
  });

  it('stops at white', () => {
    const out = glowReference(lit, crop, { ...settings, intensity: 4 });
    expect(rgbAt(out, 12, 12)).toEqual([255, 255, 255]);
  });

  it('takes the bright parts by the eye: Rec. 709 brightness on a 2.2 curve', () => {
    const green = pictureOf(11, 11, () => [0, 200, 0]);
    const blue = pictureOf(11, 11, () => [0, 0, 200]);
    const at = { ...settings, threshold: 0.5, softness: 0 };
    expect(rgbAt(glowReference(green, whole(11, 11), at), 5, 5)[1]).toBe(255);
    expect(glowReference(blue, whole(11, 11), at)).toEqual(blue);
  });

  it('counts blue in the brightness too', () => {
    const blue = pictureOf(11, 11, () => [0, 0, 255]);
    const out = glowReference(blue, whole(11, 11), {
      ...settings,
      threshold: 0.25,
      softness: 0,
      original: 0,
    });
    expect(rgbAt(out, 5, 5)).toEqual([0, 0, 255]);
  });

  it('lets light through the Softness passage on a smooth curve', () => {
    const light = lightOf(200);
    const brightness = light ** (1 / 2.2);
    const half = 0.2 * 0.5 + 0.0001;
    const t = (0.05 + half) / (2 * half);
    const through = t * t * (3 - 2 * t);
    const gray = pictureOf(11, 11, () => [200, 200, 200]);
    const out = glowReference(gray, whole(11, 11), {
      ...settings,
      threshold: brightness - 0.05,
      softness: 0.2,
      original: 0.5,
      intensity: 0.5,
    });
    const expected = valueOf(light * 0.5 + light * through * 0.5);
    expect(expected).toBe(193);
    expect(rgbAt(out, 5, 5)).toEqual([expected, expected, expected]);
  });
});

describe('lowPass', () => {
  it('averages each block in linear light', () => {
    const picture = pictureOf(4, 2, (x) => (x < 2 ? [255, 0, 0] : [0, 0, 0]));
    const small = lowPass(picture, 2);
    expect(small.width).toBe(2);
    expect(small.height).toBe(1);
    expect(rgbAt(small, 0, 0)).toEqual([255, 0, 0]);
    expect(rgbAt(small, 1, 0)).toEqual([0, 0, 0]);
    const mixed = lowPass(
      pictureOf(2, 2, (x) => (x === 0 ? [255, 255, 255] : [0, 0, 0])),
      2,
    );
    expect(rgbAt(mixed, 0, 0)).toEqual([188, 188, 188]);
  });

  it('keeps each block in its place and its colors apart', () => {
    const colors: [number, number, number][] = [
      [10, 100, 200],
      [200, 10, 100],
      [100, 200, 10],
      [50, 150, 250],
    ];
    const picture = pictureOf(5, 5, (x, y) =>
      x === 4 || y === 4
        ? [255, 255, 255]
        : (colors[Math.floor(y / 2) * 2 + Math.floor(x / 2)] ?? [0, 0, 0]),
    );
    const small = lowPass(picture, 2);
    expect([small.width, small.height]).toEqual([2, 2]);
    expect(rgbAt(small, 0, 0)).toEqual(colors[0]);
    expect(rgbAt(small, 1, 0)).toEqual(colors[1]);
    expect(rgbAt(small, 0, 1)).toEqual(colors[2]);
    expect(rgbAt(small, 1, 1)).toEqual(colors[3]);
  });
});
