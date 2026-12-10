import { describe, expect, it } from 'vitest';
import { defaultMaskSettings, maskNumbers } from './format';
import gradient from './drawn/gradient';
import shape from './drawn/shape';

describe('the mask kinds that pack their numbers', () => {
  it('gives the Shape shader its rotation in radians, a rectangle as 0', () => {
    const numbers = maskNumbers(
      shape,
      {
        ...defaultMaskSettings(shape.settings),
        shape: 'rectangle',
        rotation: 90,
      },
      0.5,
    );
    expect([...numbers].map((value) => Math.round(value * 1e4) / 1e4)).toEqual([
      0, 0.5, 0.5, 0.5, 0.5, 1.5708, 0.5, 0,
    ]);
    const ellipse = maskNumbers(shape, defaultMaskSettings(shape.settings), 0);
    expect(ellipse[0]).toBe(1);
    expect(ellipse[5]).toBe(0);
  });

  it('gives the Gradient shader its angle in radians, radial as 1', () => {
    const numbers = maskNumbers(
      gradient,
      {
        ...defaultMaskSettings(gradient.settings),
        form: 'radial',
        angle: -180,
      },
      1,
    );
    expect([...numbers].map((value) => Math.round(value * 1e4) / 1e4)).toEqual([
      1, -3.1416, 0.5, 0.5, 1, 1, 0, 0,
    ]);
  });
});
