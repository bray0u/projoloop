import { z } from 'zod';
import {
  gradientSchema,
  numberIn,
  stopId,
  UNIT_RANGE,
  type NumberRange,
} from '../values';

export const GRADIENT_DEFINITION_ID = 'generated.gradient';
export const GRADIENT_DEFINITION_VERSION = 1;

export const GRADIENT_TYPES = ['linear', 'radial', 'angular'] as const;
export type GradientType = (typeof GRADIENT_TYPES)[number];
export const GRADIENT_REPEATS = ['none', 'repeat', 'mirror'] as const;

export const GRADIENT_ANGLE_RANGE: NumberRange = { min: 0, max: 360 };
export const GRADIENT_RADIUS_RANGE: NumberRange = { min: 0, max: 2 };

const unit = numberIn(UNIT_RANGE);

export const gradientParametersSchema = z.strictObject({
  type: z.enum(GRADIENT_TYPES),
  stops: gradientSchema,
  angle: numberIn(GRADIENT_ANGLE_RANGE),
  center: z.tuple([unit, unit]),
  radius: numberIn(GRADIENT_RADIUS_RANGE),
  repeat: z.enum(GRADIENT_REPEATS),
});
export type GradientParameters = z.infer<typeof gradientParametersSchema>;

const SHAPE_SETTINGS = {
  linear: ['angle'],
  radial: ['center', 'radius'],
  angular: ['angle', 'center'],
} as const satisfies Record<GradientType, readonly string[]>;

export function gradientUses(
  type: GradientType,
  setting: 'angle' | 'center' | 'radius',
): boolean {
  return (SHAPE_SETTINGS[type] as readonly string[]).includes(setting);
}

export function defaultGradientParameters(): GradientParameters {
  return {
    type: 'linear',
    stops: [
      { id: stopId('s1'), position: 0, color: [0, 0, 0, 1] },
      { id: stopId('s2'), position: 1, color: [1, 1, 1, 1] },
    ],
    angle: 0,
    center: [0.5, 0.5],
    radius: 0.5,
    repeat: 'none',
  };
}
