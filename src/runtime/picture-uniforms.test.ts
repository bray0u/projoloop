import { describe, expect, it } from 'vitest';
import {
  mixWeights,
  packPictureUniforms,
  pictureScale,
} from './picture-uniforms';

const frame = { width: 1920, height: 1080 };
const square = { width: 1000, height: 1000 };
const wide = { width: 3840, height: 1080 };

describe('pictureScale', () => {
  it('stretches to the frame whatever the shape', () => {
    expect(pictureScale('stretch', square, frame)).toEqual([1, 1]);
  });

  it('fills a frame with a narrower picture by overflowing it vertically', () => {
    const [x, y] = pictureScale('fill', square, frame);
    expect(x).toBe(1);
    expect(y).toBeCloseTo(16 / 9);
  });

  it('fills a frame with a wider picture by overflowing it horizontally', () => {
    expect(pictureScale('fill', wide, frame)).toEqual([2, 1]);
  });

  it('fits a narrower picture with bars at the sides', () => {
    const [x, y] = pictureScale('fit', square, frame);
    expect(x).toBeCloseTo(9 / 16);
    expect(y).toBe(1);
  });

  it('fits a wider picture with bars above and below', () => {
    expect(pictureScale('fit', wide, frame)).toEqual([1, 0.5]);
  });

  it('changes nothing for a picture of the frame shape', () => {
    for (const fit of ['fill', 'fit', 'stretch'] as const) {
      expect(pictureScale(fit, { width: 1280, height: 720 }, frame)).toEqual([
        1, 1,
      ]);
    }
  });
});

describe('mixWeights', () => {
  it('shows one slot whole and the other not at all', () => {
    expect(mixWeights({ show: 1 })).toEqual([
      { color: 0, alpha: 0 },
      { color: 1, alpha: 1 },
    ]);
  });

  it('crossfades: the leaving picture fades out as the coming one fades in', () => {
    expect(
      mixWeights({ from: 0, to: 1, transition: 'crossfade', progress: 0.25 }),
    ).toEqual([
      { color: 0.75, alpha: 0.75 },
      { color: 0.25, alpha: 0.25 },
    ]);
  });

  it('fades through black: darkens the leaving picture, then lightens the coming one', () => {
    const at = (progress: number) =>
      mixWeights({ from: 1, to: 0, transition: 'black', progress });
    expect(at(0.25)).toEqual([
      { color: 0, alpha: 0 },
      { color: 0.5, alpha: 1 },
    ]);
    expect(at(0.75)).toEqual([
      { color: 0.5, alpha: 1 },
      { color: 0, alpha: 0 },
    ]);
  });
});

describe('packPictureUniforms', () => {
  it("packs each slot's scale, the mirror flag, and each slot's weights", () => {
    expect(
      packPictureUniforms({
        fit: 'fit',
        mirror: true,
        slots: [wide, undefined],
        frame,
        mix: { show: 0 },
      }),
    ).toEqual(new Float32Array([1, 0.5, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0]));
    expect(
      packPictureUniforms({
        fit: 'stretch',
        mirror: false,
        slots: [wide, square],
        frame,
        mix: { from: 0, to: 1, transition: 'crossfade', progress: 0.5 },
      }),
    ).toEqual(new Float32Array([1, 1, 1, 1, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5]));
  });
});
