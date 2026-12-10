import { describe, expect, it } from 'vitest';
import { at, clippedShare, fidelity, type Picture } from './fidelity';

function plain(
  width: number,
  height: number,
  [red, green, blue]: [number, number, number],
): Picture {
  const bgra = new Uint8Array(width * height * 4);
  for (let at = 0; at < bgra.length; at += 4) {
    bgra.set([blue, green, red, 255], at);
  }
  return { width, height, bgra };
}

function detailed(width: number, height: number, seed = 1): Picture {
  const bgra = new Uint8Array(width * height * 4);
  let state = seed;
  for (let at = 0; at < bgra.length; at += 4) {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    const gray = state % 256;
    bgra.set([gray, gray, gray, 255], at);
  }
  return { width, height, bgra };
}

function changed(
  picture: Picture,
  change: (part: number, pixel: number) => number,
): Picture {
  const bgra = picture.bgra.map((part, at) =>
    at % 4 === 3 ? part : Math.max(0, Math.min(255, change(part, at >> 2))),
  );
  return { ...picture, bgra };
}

const plainScore = (a: number, b: number) => {
  const c1 = (0.01 * 255) ** 2;
  return (2 * a * b + c1) / (a * a + b * b + c1);
};

describe('fidelity', () => {
  it('scores a picture against itself as the same', () => {
    const picture = detailed(40, 30);
    expect(fidelity(picture, picture)).toEqual({
      ssim: 1,
      largest: 0,
      changed: 0,
    });
  });

  it('scores two plain grays by their brightness alone', () => {
    const { ssim } = fidelity(
      plain(20, 20, [100, 100, 100]),
      plain(20, 20, [110, 110, 110]),
    );
    expect(ssim).toBeCloseTo(plainScore(100, 110), 10);
  });

  it('weighs green over red over blue, as the eye does', () => {
    const gray = plain(20, 20, [100, 100, 100]);
    const score = (color: [number, number, number]) =>
      fidelity(gray, plain(20, 20, color)).ssim;
    expect(score([150, 100, 100])).toBeCloseTo(
      plainScore(100, 100 + 0.299 * 50),
      10,
    );
    expect(score([100, 150, 100])).toBeCloseTo(
      plainScore(100, 100 + 0.587 * 50),
      10,
    );
    expect(score([100, 100, 150])).toBeCloseTo(
      plainScore(100, 100 + 0.114 * 50),
      10,
    );
  });

  it('scores lower as more noise is added', () => {
    const picture = detailed(64, 48);
    const noise = detailed(64, 48, 7);
    const noisy = (amount: number) =>
      changed(
        picture,
        (part, pixel) =>
          part +
          Math.round((((noise.bgra[pixel * 4] ?? 0) - 128) * amount) / 128),
      );
    const little = fidelity(picture, noisy(4)).ssim;
    const more = fidelity(picture, noisy(40)).ssim;
    expect(little).toBeLessThan(1);
    expect(more).toBeLessThan(little);
  });

  it('sees coarser grain that a mean difference misses', () => {
    const picture = detailed(64, 48);
    const width = picture.width;
    const coarse = changed(picture, (_, pixel) => {
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      const source = (y - (y % 2)) * width + (x - (x % 2));
      return picture.bgra[source * 4] ?? 0;
    });
    expect(fidelity(picture, coarse).ssim).toBeLessThan(0.8);
  });

  it('scores an inverted picture far from the original', () => {
    const picture = detailed(40, 30);
    const inverted = changed(picture, (part) => 255 - part);
    expect(fidelity(picture, inverted).ssim).toBeLessThan(0);
  });

  it('keeps the largest difference of one color part', () => {
    const picture = plain(20, 20, [100, 100, 100]);
    const one = changed(picture, (part, pixel) =>
      pixel === 37 ? part + 9 : part,
    );
    expect(fidelity(picture, one).largest).toBe(9);
    expect(fidelity(one, picture).largest).toBe(9);
  });

  it('counts the share of pixels that differ by more than 4', () => {
    const picture = plain(20, 20, [100, 100, 100]);
    const some = changed(picture, (part, pixel) => {
      if (pixel < 10) return part + 5;
      if (pixel < 30) return part + 4;
      return part;
    });
    expect(fidelity(picture, some).changed).toBe(10 / 400);
  });

  it('refuses two pictures of different sizes', () => {
    expect(() =>
      fidelity(plain(20, 20, [0, 0, 0]), plain(21, 20, [0, 0, 0])),
    ).toThrow('same size');
  });

  it('refuses a picture smaller than its window', () => {
    const small = plain(10, 20, [0, 0, 0]);
    expect(() => fidelity(small, small)).toThrow('11 by 11');
    const short = plain(20, 10, [0, 0, 0]);
    expect(() => fidelity(short, short)).toThrow('11 by 11');
  });

  it('scores a picture just the size of its window', () => {
    const one = plain(11, 11, [100, 100, 100]);
    const brighter = plain(11, 11, [110, 110, 110]);
    expect(fidelity(one, brighter).ssim).toBeCloseTo(plainScore(100, 110), 10);
  });

  it('sees a change in the last column or the last row alone', () => {
    const picture = plain(12, 12, [100, 100, 100]);
    const edge = (pick: (x: number, y: number) => boolean) =>
      changed(picture, (part, pixel) =>
        pick(pixel % 12, Math.floor(pixel / 12)) ? 200 : part,
      );
    expect(
      fidelity(
        picture,
        edge((x) => x === 11),
      ).ssim,
    ).toBeLessThan(0.99);
    expect(
      fidelity(
        picture,
        edge((_, y) => y === 11),
      ).ssim,
    ).toBeLessThan(0.99);
  });

  it('counts a difference in each color part, and none in alpha', () => {
    const picture = plain(20, 20, [100, 100, 100]);
    const withPart = (part: number, value: number) => {
      const bgra = picture.bgra.slice();
      bgra[part] = value;
      return { ...picture, bgra };
    };
    expect(fidelity(picture, withPart(0, 130)).largest).toBe(30);
    expect(fidelity(picture, withPart(1, 120)).largest).toBe(20);
    expect(fidelity(picture, withPart(2, 110)).largest).toBe(10);
    expect(fidelity(picture, withPart(3, 0))).toMatchObject({
      largest: 0,
      changed: 0,
    });
  });
});

describe('at', () => {
  it('gives the value at an index, 0 included', () => {
    expect(at([5, 0, 7], 1)).toBe(0);
    expect(at(new Float64Array([5, 0, 7]), 2)).toBe(7);
  });

  it('refuses a read outside the list', () => {
    expect(() => at([5, 0, 7], 3)).toThrow('No value at 3 of 3.');
    expect(() => at(new Uint8Array(2), -1)).toThrow('No value at -1 of 2.');
    expect(() => at(new Float64Array(4), 1.5)).toThrow('No value at 1.5');
  });
});

describe('clippedShare', () => {
  it('counts the pixels that are pure black or pure white, not one part at its end', () => {
    const picture = plain(2, 2, [10, 20, 30]);
    picture.bgra.set([0, 0, 0, 255], 0);
    picture.bgra.set([255, 255, 255, 255], 4);
    picture.bgra.set([0, 255, 0, 255], 8);
    picture.bgra.set([255, 0, 0, 255], 12);
    expect(clippedShare(picture)).toBe(2 / 4);
  });

  it('gives 0 for a picture all in shades', () => {
    expect(clippedShare(plain(3, 2, [1, 254, 128]))).toBe(0);
  });
});
