import { z } from 'zod';
import { colorSchema, type Color } from '../values';

export const SOLID_COLOR_DEFINITION_ID = 'generated.solid-color';
export const SOLID_COLOR_DEFINITION_VERSION = 1;

export const solidColorParametersSchema = z.strictObject({
  color: colorSchema,
});
export type SolidColorParameters = z.infer<typeof solidColorParametersSchema>;

export function defaultSolidColorParameters(): SolidColorParameters {
  const white: Color = [1, 1, 1, 1];
  return { color: white };
}
