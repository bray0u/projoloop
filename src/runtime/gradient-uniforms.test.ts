import { describe, expect, it } from 'vitest';
import {
  defaultGradientParameters,
  type GradientParameters,
} from '../domain/definitions/gradient';
import { stopId, type StopId } from '../domain/values';
import {
  GRADIENT_UNIFORM_FLOATS,
  packGradientUniforms,
} from './gradient-uniforms';

const extent = { width: 1920, height: 1080 };
const pack = (change: Partial<GradientParameters> = {}) =>
  Array.from(
    packGradientUniforms({ ...defaultGradientParameters(), ...change }, extent),
  );

describe('packGradientUniforms', () => {
  it('fills the whole uniform block of the gradient shader', () => {
    expect(GRADIENT_UNIFORM_FLOATS).toBe(88);
    expect(pack()).toHaveLength(88);
  });

  it('packs the default gradient', () => {
    const data = pack();
    expect(data.slice(0, 3)).toEqual([0, 0, 2]);
    expect(data[3]).toBeCloseTo(16 / 9, 6);
    expect(data.slice(4, 8)).toEqual([0.5, 0.5, 0, 0.5]);
    expect(data.slice(8, 24)).toEqual([0, 1, ...Array<number>(14).fill(0)]);
    expect(data.slice(24, 32)).toEqual([0, 0, 0, 1, 1, 1, 1, 1]);
    expect(data.slice(32)).toEqual(Array<number>(56).fill(0));
  });

  it.each([
    ['linear', 0],
    ['radial', 1],
    ['angular', 2],
  ] as const)('numbers the %s type %d', (type, code) => {
    expect(pack({ type })[0]).toBe(code);
  });

  it.each([
    ['none', 0],
    ['repeat', 1],
    ['mirror', 2],
  ] as const)('numbers the %s repeat behavior %d', (repeat, code) => {
    expect(pack({ repeat })[1]).toBe(code);
  });

  it('converts the angle from degrees to radians', () => {
    expect(pack({ angle: 180 })[6]).toBeCloseTo(Math.PI, 6);
    expect(pack({ angle: 90 })[6]).toBeCloseTo(Math.PI / 2, 6);
  });

  it('passes center and radius through', () => {
    const data = pack({ center: [0.25, 0.75], radius: 1.5 });
    expect(data.slice(4, 6)).toEqual([0.25, 0.75]);
    expect(data[7]).toBe(1.5);
  });

  it('uses the frame aspect of the given size', () => {
    const square = packGradientUniforms(defaultGradientParameters(), {
      width: 500,
      height: 500,
    });
    expect(square[3]).toBe(1);
  });

  it('stores stop colors as the screen shows them (sRGB), premultiplied by alpha', () => {
    const data = pack({
      stops: [
        { id: stopId('s1'), position: 0.25, color: [1, 0.5, 0.25, 0.5] },
        { id: stopId('s2'), position: 0.5, color: [0, 0, 0, 1] },
        { id: stopId('s3'), position: 0.75, color: [1, 1, 1, 1] },
      ],
    });
    expect(data[2]).toBe(3);
    expect(data.slice(8, 11)).toEqual([0.25, 0.5, 0.75]);
    const first = data.slice(24, 28);
    expect(first[0]).toBeCloseTo(0.5, 5);
    expect(first[1]).toBeCloseTo(0.25, 5);
    expect(first[2]).toBeCloseTo(0.125, 5);
    expect(first[3]).toBe(0.5);
    expect(data.slice(28, 36)).toEqual([0, 0, 0, 1, 1, 1, 1, 1]);
  });

  it('holds 16 stops', () => {
    const stops = Array.from({ length: 16 }, (_, i) => ({
      id: `s${String(i + 1)}` as StopId,
      position: i / 15,
      color: [1, 1, 1, 1] as [number, number, number, number],
    }));
    const data = pack({ stops });
    expect(data[2]).toBe(16);
    expect(data[23]).toBe(1);
    expect(data.slice(84, 88)).toEqual([1, 1, 1, 1]);
  });
});
