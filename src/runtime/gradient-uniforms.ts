import type { GradientParameters } from '../domain/definitions/gradient';
import { GRADIENT_MAX_STOPS, type Color } from '../domain/values';

const KIND = { linear: 0, radial: 1, angular: 2 } as const;
const REPEAT = { none: 0, repeat: 1, mirror: 2 } as const;

const HEADER_FLOATS = 8;
const POSITIONS_AT = HEADER_FLOATS;
const COLORS_AT = POSITIONS_AT + GRADIENT_MAX_STOPS;

export const GRADIENT_UNIFORM_FLOATS = COLORS_AT + GRADIENT_MAX_STOPS * 4;

export function packGradientUniforms(
  parameters: GradientParameters,
  extent: { width: number; height: number },
): Float32Array<ArrayBuffer> {
  const data = new Float32Array(GRADIENT_UNIFORM_FLOATS);
  data.set([
    KIND[parameters.type],
    REPEAT[parameters.repeat],
    parameters.stops.length,
    extent.width / extent.height,
    parameters.center[0],
    parameters.center[1],
    (parameters.angle * Math.PI) / 180,
    parameters.radius,
  ]);
  parameters.stops.forEach((stop, i) => {
    data[POSITIONS_AT + i] = stop.position;
    data.set(premultiplied(stop.color), COLORS_AT + i * 4);
  });
  return data;
}

export function gradientOpaque(uniforms: Float32Array): boolean {
  const count = uniforms[2] ?? 0;
  for (let stop = 0; stop < count; stop += 1) {
    if (uniforms[COLORS_AT + stop * 4 + 3] !== 1) return false;
  }
  return true;
}

const premultiplied = ([r, g, b, a]: Color): Color => [r * a, g * a, b * a, a];
