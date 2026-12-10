import { z } from 'zod';
import { colorSchema, numberIn, type Color, type NumberRange } from '../values';

export const TEXT_DEFINITION_ID = 'generated.text';
export const TEXT_DEFINITION_VERSION = 1;

export const TEXT_PREVIEW_SOURCE_ID = 'ffffffff-0215-4000-8000-ffffffffffff';

export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export const FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2'] as const;

export const TEXT_SIZE_RANGE: NumberRange = { min: 0.01, max: 1 };
export const LINE_SPACING_RANGE: NumberRange = { min: 0.5, max: 3 };
export const TEXT_MAX_LENGTH = 2000;

export const fontFileSchema = z
  .string()
  .regex(new RegExp(`^[^/\\\\]+\\.(${FONT_EXTENSIONS.join('|')})$`, 'i'));

export const fontSchema = z.discriminatedUnion('from', [
  z.strictObject({ from: z.literal('app') }),
  z.strictObject({ from: z.literal('added'), file: fontFileSchema }),
  z.strictObject({ from: z.literal('installed'), family: z.string().min(1) }),
]);
export type TextFont = z.infer<typeof fontSchema>;

export const textParametersSchema = z.strictObject({
  text: z.string().max(TEXT_MAX_LENGTH),
  font: fontSchema,
  bold: z.boolean(),
  italic: z.boolean(),
  size: numberIn(TEXT_SIZE_RANGE),
  align: z.enum(TEXT_ALIGNS),
  lineSpacing: numberIn(LINE_SPACING_RANGE),
  color: colorSchema,
});
export type TextParameters = z.infer<typeof textParametersSchema>;

export function defaultTextParameters(): TextParameters {
  const white: Color = [1, 1, 1, 1];
  return {
    text: 'Text',
    font: { from: 'app' },
    bold: false,
    italic: false,
    size: 0.12,
    align: 'center',
    lineSpacing: 1,
    color: white,
  };
}
