import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../effects/format';
import curves from '../effects/color/curves';
import { plainEffectShader } from './effect-shader';
import { packPlainUniforms, plainUniformFloats } from './render-plan';

if (curves.kind !== 'plain') throw new Error('Curves is a plain effect.');
const file = curves;
const defaults = defaultSettings(file.settings);
const TABLE = 4;

describe('Curves on the GPU', () => {
  it('reads its table after its settings, 320 rows of four', () => {
    expect(plainUniformFloats(file)).toBe(TABLE + 320 * 4);
    expect(plainEffectShader(file, file.fragment ?? '')).toContain(
      'table: array<vec4f, 320>,',
    );
  });

  it('packs straight curves as the identity', () => {
    const data = packPlainUniforms(file, defaults);
    expect([...data.slice(TABLE + 255 * 4, TABLE + 256 * 4)]).toEqual([
      1, 1, 1, 1,
    ]);
    expect(data[TABLE + 128 * 4]).toBeCloseTo(128 / 255);
  });

  it('packs each channel’s own curve in its place, alpha last', () => {
    const dark = [
      [0, 0],
      [1, 0.5],
    ] as [number, number][];
    const data = packPlainUniforms(file, defaults, {
      green: dark,
      alpha: dark,
    });
    const last = TABLE + 255 * 4;
    expect([...data.slice(last, last + 4)]).toEqual([1, 0.5, 1, 1]);
    expect(data.at(-1)).toBeCloseTo(0.5);
  });
});
