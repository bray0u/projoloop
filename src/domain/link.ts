import { z } from 'zod';
import { BEATS_PER_BAR } from './timeline';

export const LINK_QUANTUM = BEATS_PER_BAR;

export const linkReadingSchema = z.strictObject({
  peers: z.number().int().min(0),
  tempo: z.number().positive(),
  phase: z.number().min(0).max(LINK_QUANTUM),
});
export type LinkReading = z.infer<typeof linkReadingSchema>;

export const linkAnswerSchema = linkReadingSchema.nullable();
