import { z } from 'zod';

export const RENDER_QUALITIES = ['high', 'balanced'] as const;

export type RenderQuality = (typeof RENDER_QUALITIES)[number];

export const RENDER_QUALITY_DEFAULT: RenderQuality = 'balanced';

export const renderQualitySchema = z.enum(RENDER_QUALITIES);
