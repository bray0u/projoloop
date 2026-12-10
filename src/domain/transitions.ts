import { z } from 'zod';
import { TRANSITION_BEATS_RANGE } from './definitions/media';

export const START_KINDS = ['cut', 'fade', 'crossfade'] as const;
export type StartKind = (typeof START_KINDS)[number];

export const END_KINDS = ['cut', 'fade'] as const;
export type EndKind = (typeof END_KINDS)[number];

export const FADE_CLOCKS = ['beats', 'seconds'] as const;
export type FadeClock = (typeof FADE_CLOCKS)[number];

export const TRANSITION_SECONDS_RANGE = { min: 0.1, max: 30 };

export const lengthRange = (clock: FadeClock) =>
  clock === 'beats' ? TRANSITION_BEATS_RANGE : TRANSITION_SECONDS_RANGE;

const within = ({ min, max }: { min: number; max: number }) =>
  z.number().min(min).max(max);

const lengths = {
  beats: within(TRANSITION_BEATS_RANGE),
  seconds: within(TRANSITION_SECONDS_RANGE).default(1),
};

export const startTransitionSchema = z.strictObject({
  kind: z.enum(START_KINDS),
  ...lengths,
});
export type StartTransition = z.infer<typeof startTransitionSchema>;

export const endTransitionSchema = z.strictObject({
  kind: z.enum(END_KINDS),
  ...lengths,
});
export type EndTransition = z.infer<typeof endTransitionSchema>;

export const transitionsSchema = z.strictObject({
  start: startTransitionSchema,
  end: endTransitionSchema,
});
export type Transitions = z.infer<typeof transitionsSchema>;

export const DEFAULT_TRANSITIONS: Transitions = {
  start: { kind: 'cut', beats: 1, seconds: 1 },
  end: { kind: 'cut', beats: 1, seconds: 1 },
};

const ownLength = z
  .number()
  .min(Math.min(TRANSITION_BEATS_RANGE.min, TRANSITION_SECONDS_RANGE.min))
  .max(Math.max(TRANSITION_BEATS_RANGE.max, TRANSITION_SECONDS_RANGE.max));

export const ownTransitionsSchema = z.strictObject({
  start: z
    .strictObject({ kind: z.enum(START_KINDS), length: ownLength })
    .optional(),
  end: z
    .strictObject({ kind: z.enum(END_KINDS), length: ownLength })
    .optional(),
});
export type OwnTransitions = z.infer<typeof ownTransitionsSchema>;

export type Side = keyof Transitions;

export function copiedSides(own: OwnTransitions): OwnTransitions {
  return {
    ...(own.start && { start: { ...own.start } }),
    ...(own.end && { end: { ...own.end } }),
  };
}

export function convertedSides(
  own: OwnTransitions,
  factor: number,
  clock: FadeClock,
): OwnTransitions {
  const { min, max } = lengthRange(clock);
  const length = (was: number) => Math.min(max, Math.max(min, was * factor));
  return {
    ...(own.start && {
      start: { ...own.start, length: length(own.start.length) },
    }),
    ...(own.end && { end: { ...own.end, length: length(own.end.length) } }),
  };
}

export interface Timed<Kind extends StartKind = StartKind> {
  kind: Kind;
  length: number;
}

export interface Sides {
  clock: FadeClock;
  start: Timed;
  end: Timed<EndKind>;
}

export const CUTS: Sides = {
  clock: 'beats',
  start: { kind: 'cut', length: 1 },
  end: { kind: 'cut', length: 1 },
};

export const sideLength = (side: Timed): number =>
  side.kind === 'cut' ? 0 : side.length;

export function showSides(show: Transitions, clock: FadeClock): Sides {
  return {
    clock,
    start: { kind: show.start.kind, length: show.start[clock] },
    end: { kind: show.end.kind, length: show.end[clock] },
  };
}

export function resolved(
  own: OwnTransitions,
  show: Transitions,
  clock: FadeClock,
): Sides {
  const shown = showSides(show, clock);
  return {
    clock,
    start: own.start ?? shown.start,
    end: own.end ?? shown.end,
  };
}

export function fitted(sides: Sides, room: number): Sides {
  const wanted = sideLength(sides.start) + sideLength(sides.end);
  if (wanted <= room) return sides;
  const share = Math.max(0, room) / wanted;
  return {
    clock: sides.clock,
    start: { ...sides.start, length: sides.start.length * share },
    end: { ...sides.end, length: sides.end.length * share },
  };
}

export interface FadePlan {
  kind: 'blend' | 'dip';
  clock: FadeClock;
  length: number;
  split: number;
}

export function fadePlan(
  sides: Sides,
  from: string | null,
  to: string | null,
): FadePlan | undefined {
  const { clock } = sides;
  if (sides.start.kind === 'crossfade') {
    const { length } = sides.start;
    return length > 0 ? { kind: 'blend', clock, length, split: 0 } : undefined;
  }
  const falls = from === null ? 0 : sideLength(sides.end);
  const rises = to === null ? 0 : sideLength(sides.start);
  const length = falls + rises;
  return length > 0
    ? { kind: 'dip', clock, length, split: falls / length }
    : undefined;
}

export interface SideMark<Kind extends StartKind = StartKind> {
  kind: Kind;
  own: boolean;
  beats?: number;
}

export interface Marks {
  start: SideMark;
  end?: SideMark<EndKind> | undefined;
}

export const beatsPer = (clock: FadeClock, bpm: number): number =>
  clock === 'beats' ? 1 : bpm / 60;

function sideMark<Kind extends StartKind>(
  kind: Kind,
  own: boolean,
  played: Timed,
  rate: number,
): SideMark<Kind> {
  const beats = sideLength(played) * rate;
  return beats > 0 ? { kind, own, beats } : { kind, own };
}

export function clipMarks(
  own: OwnTransitions,
  sides: Sides,
  played: Sides,
  bpm: number,
): Marks {
  const rate = beatsPer(played.clock, bpm);
  return {
    start: sideMark(
      sides.start.kind,
      own.start !== undefined,
      played.start,
      rate,
    ),
    end: sideMark(sides.end.kind, own.end !== undefined, played.end, rate),
  };
}

export const showMarks = (sides: Sides, bpm: number): Marks => ({
  start: sideMark(
    sides.start.kind,
    false,
    sides.start,
    beatsPer(sides.clock, bpm),
  ),
});
