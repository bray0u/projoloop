import { z } from 'zod';
import { settingKeySchema } from '../setting-key';
import { numberIn, UNIT_RANGE, type NumberRange } from '../values';

export const audioInputIdSchema = z.uuid().brand<'AudioInputId'>();
export type AudioInputId = z.infer<typeof audioInputIdSchema>;
export const reactionIdSchema = z.uuid().brand<'ReactionId'>();
export type ReactionId = z.infer<typeof reactionIdSchema>;

export const GAIN_DB_RANGE: NumberRange = { min: -24, max: 24 };

export const audioInputSchema = z.strictObject({
  id: audioInputIdSchema,
  name: z.string().min(1),
  gain: numberIn(GAIN_DB_RANGE),
});
export type AudioInput = z.infer<typeof audioInputSchema>;

export const MAIN_AUDIO_NAME = 'Main audio';

export const BEAT_SOURCES = ['manual', 'audio', 'link', 'midi'] as const;
export type BeatSource = (typeof BEAT_SOURCES)[number];
export const BPM_RANGE: NumberRange = { min: 20, max: 300 };
export const DEFAULT_BPM = 120;

export const COMPENSATION_MS_RANGE: NumberRange = { min: -250, max: 250 };

const tempoFields = {
  source: z.enum(BEAT_SOURCES),
  bpm: numberIn(BPM_RANGE),
  input: audioInputIdSchema.nullable(),
};

export type BeatClockSettings = z.infer<z.ZodObject<typeof tempoFields>>;

export const beatClockSchema = z.strictObject({
  ...tempoFields,
  compensation: numberIn(COMPENSATION_MS_RANGE).int().default(0),
});
export type SavedBeatClock = z.infer<typeof beatClockSchema>;

export function signedMs(ms: number): string {
  return ms > 0 ? `+${String(ms)}` : String(ms);
}

export function defaultBeatClock(): SavedBeatClock {
  return { source: 'manual', bpm: DEFAULT_BPM, input: null, compensation: 0 };
}

export const SIGNALS = [
  'level',
  'low',
  'mid',
  'high',
  'onset',
  'beat',
  'bar-ramp',
] as const;
export type Signal = (typeof SIGNALS)[number];

export const CLOCK_SIGNALS = ['beat', 'bar-ramp'] as const;

export function followsClock(signal: Signal): boolean {
  return (CLOCK_SIGNALS as readonly Signal[]).includes(signal);
}

export const RAMP_BARS = [1, 2, 4, 8] as const;
export type RampBars = (typeof RAMP_BARS)[number];

export const DIRECTIONS = ['up', 'down', 'both'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const ENVELOPE_MS_RANGE: NumberRange = { min: 0, max: 10_000 };
export const DELAY_MS_RANGE: NumberRange = { min: 0, max: 2000 };

const time = numberIn(ENVELOPE_MS_RANGE);

export const reactionSchema = z.strictObject({
  id: reactionIdSchema,
  target: z.strictObject({
    owner: z.uuid(),
    key: settingKeySchema,
  }),
  signal: z.enum(SIGNALS),
  input: audioInputIdSchema.nullable(),
  depth: numberIn(UNIT_RANGE),
  direction: z.enum(DIRECTIONS),
  attack: time,
  hold: time,
  release: time,
  delay: numberIn(DELAY_MS_RANGE),
  bars: z.literal(RAMP_BARS).default(1),
});
export type Reaction = z.infer<typeof reactionSchema>;
export type ReactionTarget = Reaction['target'];
