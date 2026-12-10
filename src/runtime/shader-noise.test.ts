import { describe, expect, it } from 'vitest';
import {
  noise2d,
  noise3d,
  NOISE_2D_SIZE,
  NOISE_3D_SIZE,
  NOISE_SHIFT,
} from './shader-noise';

const at2d = (data: Uint8Array, x: number, y: number): number[] => {
  const start = (y * NOISE_2D_SIZE + x) * 4;
  return [...data.subarray(start, start + 4)];
};

describe('the noise pictures a pasted shader can read (227)', () => {
  it('gives the same Noise 2D on every start', () => {
    const data = noise2d();
    expect(data).toHaveLength(NOISE_2D_SIZE * NOISE_2D_SIZE * 4);
    expect(noise2d()).toEqual(data);
    expect(at2d(data, 0, 0)).toEqual([89, 33, 129, 4]);
    expect(at2d(data, 255, 255)).toEqual([177, 181, 125, 160]);
  });

  it('fills every level of gray, not one value', () => {
    const seen = new Set(noise2d());
    expect(seen.size).toBe(256);
  });

  it('keeps green and alpha as red and blue moved by the known shift', () => {
    const data = noise2d();
    const [dx, dy] = NOISE_SHIFT;
    for (const [x, y] of [
      [0, 0],
      [40, 20],
      [255, 3],
      [12, 250],
    ] as const) {
      const [, green, , alpha] = at2d(data, x, y);
      const [red, , blue] = at2d(
        data,
        (x - dx + NOISE_2D_SIZE) % NOISE_2D_SIZE,
        (y - dy + NOISE_2D_SIZE) % NOISE_2D_SIZE,
      );
      expect([green, alpha]).toEqual([red, blue]);
    }
  });

  it('gives the same Noise 3D on every start, unlike Noise 2D', () => {
    const data = noise3d();
    expect(data).toHaveLength(NOISE_3D_SIZE ** 3 * 4);
    expect(noise3d()).toEqual(data);
    expect([...data.subarray(0, 4)]).toEqual([170, 165, 110, 25]);
    expect([...data.subarray(0, 64)]).not.toEqual([
      ...noise2d().subarray(0, 64),
    ]);
  });
});
