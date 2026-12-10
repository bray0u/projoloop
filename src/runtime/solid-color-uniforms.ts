import type { SolidColorParameters } from '../domain/definitions/solid-color';
import { toLinearPremultiplied } from '../domain/values';

export const SOLID_COLOR_UNIFORM_FLOATS = 4;

export function packSolidColorUniforms({
  color,
}: SolidColorParameters): Float32Array<ArrayBuffer> {
  return new Float32Array(toLinearPremultiplied(color));
}

export const solidColorOpaque = (uniforms: Float32Array): boolean =>
  uniforms[3] === 1;
