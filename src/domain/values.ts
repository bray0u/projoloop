import { z } from 'zod';

export interface NumberRange {
  min: number;
  max: number;
}

export const UNIT_RANGE: NumberRange = { min: 0, max: 1 };

export function numberIn({ min, max }: NumberRange) {
  return z.number().min(min).max(max);
}

const unit = numberIn(UNIT_RANGE);

export const colorSchema = z.tuple([unit, unit, unit, unit]);
export type Color = z.infer<typeof colorSchema>;
export type EncodedSrgb = [number, number, number];

export const vector2Schema = z.tuple([z.number(), z.number()]);
export type Vector2 = z.infer<typeof vector2Schema>;

const stopIdSchema = z
  .string()
  .regex(/^s[1-9]\d*$/)
  .brand<'StopId'>();
export type StopId = z.infer<typeof stopIdSchema>;

export const stopId = (id: `s${number}`) => id as StopId;

export function newStopId(stops: readonly { id: StopId }[]): StopId {
  const highest = Math.max(0, ...stops.map((stop) => Number(stop.id.slice(1))));
  return `s${String(highest + 1)}` as StopId;
}

const gradientStopSchema = z.strictObject({
  id: stopIdSchema,
  position: unit,
  color: colorSchema,
});

export const GRADIENT_MIN_STOPS = 2;
export const GRADIENT_MAX_STOPS = 16;

function neverDecreases(positions: number[]): boolean {
  let previous = 0;
  for (const position of positions) {
    if (position < previous) return false;
    previous = position;
  }
  return true;
}

export const gradientSchema = z
  .array(gradientStopSchema)
  .min(GRADIENT_MIN_STOPS)
  .max(GRADIENT_MAX_STOPS)
  .refine((stops) => neverDecreases(stops.map((stop) => stop.position)), {
    error: 'Gradient stop positions must not decrease.',
  })
  .refine(
    (stops) => new Set(stops.map((stop) => stop.id)).size === stops.length,
    { error: 'Two stops of the gradient have the same ID.' },
  );
export type Gradient = z.infer<typeof gradientSchema>;

export function srgbToLinear(component: number): number {
  return component <= 0.04045
    ? component / 12.92
    : ((component + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(component: number): number {
  return component <= 0.0031308
    ? component * 12.92
    : 1.055 * component ** (1 / 2.4) - 0.055;
}

export function toLinearPremultiplied([r, g, b, a]: Color): Color {
  return [srgbToLinear(r) * a, srgbToLinear(g) * a, srgbToLinear(b) * a, a];
}
