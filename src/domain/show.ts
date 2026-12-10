import { z } from 'zod';
import { valueTargetSchema } from './definitions/controls';

export const LAUNCH_TIMINGS = ['immediate', 'beat', 'bar'] as const;
export type LaunchTiming = (typeof LAUNCH_TIMINGS)[number];

const showPresetIdSchema = z.uuid().brand<'ShowPresetId'>();
export type ShowPresetId = z.infer<typeof showPresetIdSchema>;

const presetValueSchema = z.strictObject({
  target: valueTargetSchema,
  value: z.number(),
});
export type PresetValue = z.infer<typeof presetValueSchema>;

export const showPresetSchema = z.strictObject({
  id: showPresetIdSchema,
  name: z.string().min(1),
  destinations: z.array(z.uuid()),
  surfaces: z.array(
    z.strictObject({ id: z.uuid(), scene: z.uuid().nullable() }),
  ),
  values: z.array(presetValueSchema),
});
export type ShowPreset = z.infer<typeof showPresetSchema>;

export const AUTO_KINDS = ['scenes', 'presets', 'arrangements'] as const;
export type AutoKind = (typeof AUTO_KINDS)[number];
export const AUTO_SURFACES = ['together', 'each'] as const;
export const AUTO_ORDERS = ['in-order', 'random'] as const;
export const AUTO_UNITS = ['bars', 'seconds', 'minutes'] as const;
export const AUTO_COUNT_RANGE = { min: 1, max: 999 };

export const autoSetupSchema = z.strictObject({
  kinds: z.array(z.enum(AUTO_KINDS)).min(1).default(['scenes']),
  surfaces: z.enum(AUTO_SURFACES).default('together'),
  order: z.enum(AUTO_ORDERS).default('in-order'),
  unit: z.enum(AUTO_UNITS).default('bars'),
  count: z.int().min(AUTO_COUNT_RANGE.min).max(AUTO_COUNT_RANGE.max).default(8),
  leftOut: z.array(z.uuid()).default([]),
});
export type AutoSetup = z.infer<typeof autoSetupSchema>;

export const DEFAULT_AUTO: AutoSetup = {
  kinds: ['scenes'],
  surfaces: 'together',
  order: 'in-order',
  unit: 'bars',
  count: 8,
  leftOut: [],
};
