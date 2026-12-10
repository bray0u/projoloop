import { z } from 'zod';
import type { NumberRange } from './values';

export const TOOLTIP_DELAY_MS_RANGE: NumberRange = { min: 0, max: 1000 };

export const TOOLTIP_DELAY_MS_DEFAULT = 0;

export const tooltipDelaySchema = z
  .number()
  .int()
  .min(TOOLTIP_DELAY_MS_RANGE.min)
  .max(TOOLTIP_DELAY_MS_RANGE.max);
