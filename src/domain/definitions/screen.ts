import { z } from 'zod';

export const SCREEN_DEFINITION_ID = 'capture.screen';
export const SCREEN_DEFINITION_VERSION = 1;

export const SCREEN_FPS_RANGE = { min: 5, max: 60 };
export const SCREEN_FPS_DEFAULT = 30;

export const screenParametersSchema = z.strictObject({
  cursor: z.boolean(),
  fps: z.int().min(SCREEN_FPS_RANGE.min).max(SCREEN_FPS_RANGE.max),
});
export type ScreenParameters = z.infer<typeof screenParametersSchema>;

export function defaultScreenParameters(): ScreenParameters {
  return { cursor: false, fps: SCREEN_FPS_DEFAULT };
}
