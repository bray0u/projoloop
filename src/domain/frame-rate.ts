import { z } from 'zod';

export const FRAME_RATES = [60, 30] as const;

export type FrameRate = (typeof FRAME_RATES)[number];

export const FRAME_RATE_DEFAULT: FrameRate = 60;

export const frameRateSchema = z.union([z.literal(60), z.literal(30)]);
