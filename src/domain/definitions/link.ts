import { z } from 'zod';
import type { NumberRange } from '../values';
import { CAMERA_DEFINITION_ID } from './camera';
import { SCREEN_DEFINITION_ID } from './screen';
import {
  IMAGE_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
} from './media';

export const LINK_DEFINITION_ID = 'link.layer';
export const LINK_DEFINITION_VERSION = 1;

export const OFFSET_UNITS = ['seconds', 'beats', 'frames'] as const;
export type OffsetUnit = (typeof OFFSET_UNITS)[number];

export const OFFSET_RANGES: Record<OffsetUnit, NumberRange> = {
  seconds: { min: -3600, max: 3600 },
  beats: { min: -1024, max: 1024 },
  frames: { min: -100_000, max: 100_000 },
};

export const timeOffsetSchema = z
  .strictObject({ value: z.number(), unit: z.enum(OFFSET_UNITS) })
  .refine(({ value, unit }) => fitsOffset(value, unit), {
    error: 'A time offset must be within its unit’s range; frames are whole.',
  });
export type TimeOffset = z.infer<typeof timeOffsetSchema>;

export const NO_OFFSET: TimeOffset = { value: 0, unit: 'seconds' };

export function fitsOffset(value: number, unit: OffsetUnit): boolean {
  const { min, max } = OFFSET_RANGES[unit];
  if (!(value >= min && value <= max)) return false;
  return unit !== 'frames' || Number.isInteger(value);
}

export function fittedOffset(value: number, unit: OffsetUnit): TimeOffset {
  const { min, max } = OFFSET_RANGES[unit];
  const whole = unit === 'frames' ? Math.round(value) : value;
  return { value: Math.min(max, Math.max(min, whole)), unit };
}

export function offsetSeconds(
  { value, unit }: TimeOffset,
  timing: { bpm: number; rate: number },
): number {
  if (unit === 'beats') return (value * 60) / timing.bpm;
  if (unit === 'frames') return value / timing.rate;
  return value;
}

export const LINKABLE_SOURCES: readonly string[] = [
  IMAGE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  CAMERA_DEFINITION_ID,
  SCREEN_DEFINITION_ID,
];
