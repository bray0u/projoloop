import { z } from 'zod';
import { numberIn } from './values';

export const BLEND_EDGES = ['left', 'right', 'top', 'bottom'] as const;
export type BlendEdge = (typeof BLEND_EDGES)[number];

export const BLEND_WIDTH_PX_RANGE = { min: 0, max: 1000 } as const;
export const BLEND_POWER_RANGE = { min: 0.5, max: 4 } as const;
export const BLEND_GAMMA_RANGE = { min: 1, max: 3 } as const;

export const BLEND_DEFAULT_POWER = 2;
export const BLEND_DEFAULT_GAMMA = 2.2;
export const BLEND_START_WIDTH = 200;

const edgeSchema = z.strictObject({
  widthPx: z.int().min(BLEND_WIDTH_PX_RANGE.min).max(BLEND_WIDTH_PX_RANGE.max),
  power: numberIn(BLEND_POWER_RANGE),
});

export const edgeBlendSchema = z.strictObject({
  gamma: numberIn(BLEND_GAMMA_RANGE),
  left: edgeSchema,
  right: edgeSchema,
  top: edgeSchema,
  bottom: edgeSchema,
});
export type EdgeBlend = z.infer<typeof edgeBlendSchema>;

export function defaultBlend(): EdgeBlend {
  const off = () => ({ widthPx: 0, power: BLEND_DEFAULT_POWER });
  return {
    gamma: BLEND_DEFAULT_GAMMA,
    left: off(),
    right: off(),
    top: off(),
    bottom: off(),
  };
}

export function isBlended(blend: EdgeBlend | undefined): blend is EdgeBlend {
  return (
    blend !== undefined && BLEND_EDGES.some((edge) => blend[edge].widthPx > 0)
  );
}

export function blendLight(t: number, power: number): number {
  const half = Math.min(t, 1 - t);
  const bent = 0.5 * (2 * half) ** power;
  return t < 0.5 ? bent : 1 - bent;
}

const SCREEN_GAMMA = 2.2;

export function blendLevel(t: number, power: number, gamma: number): number {
  return blendLight(t, power) ** (SCREEN_GAMMA / gamma);
}
