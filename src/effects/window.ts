import type { NumberRange } from '../domain/values';
import type { HistoryFrame, HistoryState, HistoryWork } from './history';

export const WINDOW_RATE = 30;

export const WINDOW_SECONDS = 4;

export const WINDOW_SLOTS = WINDOW_RATE * WINDOW_SECONDS;

export const BEATS_RANGE: NumberRange = { min: 0.25, max: 4 };

const PIXEL_BYTES = { 'rgba8unorm-srgb': 4 } as const;

export const WINDOW_FORMAT: keyof typeof PIXEL_BYTES = 'rgba8unorm-srgb';

export const WINDOW_PIXEL_BYTES = PIXEL_BYTES[WINDOW_FORMAT];

const PERIOD = 1 / WINDOW_RATE;

export function windowExtent({
  width,
  height,
}: {
  width: number;
  height: number;
}): { width: number; height: number } {
  return { width: Math.ceil(width / 2), height: Math.ceil(height / 2) };
}

export function span(beats: number, perBeat: number): number {
  const seconds = Math.min(beats * perBeat, WINDOW_SECONDS);
  return Math.max(1, seconds * WINDOW_RATE);
}

export interface BeatSeen {
  beat: number;
  now: number;
}

export function beatLength(
  before: BeatSeen | undefined,
  seen: BeatSeen,
): number | undefined {
  if (!before || seen.beat <= before.beat) return undefined;
  const length = (seen.now - before.now) / 1000 / (seen.beat - before.beat);
  return length >= 0.2 && length <= 2 ? length : undefined;
}

export function keeps(
  state: Pick<HistoryState, 'seeded' | 'carry'>,
  seconds: number,
): { keep: boolean; carry: number } {
  if (!state.seeded) return { keep: true, carry: 0 };
  const owed = state.carry + seconds;
  if (owed < PERIOD) return { keep: false, carry: owed };
  return { keep: true, carry: Math.min(owed - PERIOD, PERIOD) };
}

export function held(written: number): { oldest: number; newest: number } {
  return {
    oldest: Math.max(0, written - WINDOW_SLOTS),
    newest: Math.max(0, written - 1),
  };
}

export function readAt(
  at: number,
  written: number,
): { a: number; b: number; t: number } {
  const { oldest, newest } = held(written);
  const place = Math.min(Math.max(at, oldest), newest);
  const first = Math.floor(place);
  const second = Math.min(first + 1, newest);
  return {
    a: first % WINDOW_SLOTS,
    b: second % WINDOW_SLOTS,
    t: place - first,
  };
}

export type Shown =
  | { live: true }
  | { live?: false; at: number; also?: { at: number; weight: number } };

function places(
  view: Shown,
  written: number,
): {
  reads: readonly [number, number, number, number];
  mix: readonly [number, number, number, number];
} {
  if (view.live === true) return { reads: [0, 0, 0, 0], mix: [0, 0, 0, 1] };
  const first = readAt(view.at, written);
  const other = view.also ? readAt(view.also.at, written) : first;
  return {
    reads: [first.a, first.b, other.a, other.b],
    mix: [first.t, other.t, view.also?.weight ?? 0, 0],
  };
}

export function windowWork(
  shown: (written: number) => Shown,
  {
    state,
    seconds,
    held: paused,
  }: Pick<HistoryFrame, 'state' | 'seconds' | 'held'>,
  still = false,
): HistoryWork {
  const kept =
    (still || paused) && state.seeded
      ? { keep: false, carry: state.carry }
      : keeps(state, seconds);
  const written = state.written + Number(kept.keep);
  const { reads, mix } = places(shown(written), written);
  return {
    before: kept.keep ? [state.written % WINDOW_SLOTS] : [],
    read: reads[0],
    after: undefined,
    uniforms: new Float32Array(mix),
    window: reads,
    state: { written, carry: kept.carry },
  };
}

export function anchored(
  on: boolean,
  { state, now }: Pick<HistoryFrame, 'state' | 'now'>,
): { anchor: number | undefined; since: number | undefined; seconds: number } {
  if (!on) return { anchor: undefined, since: undefined, seconds: 0 };
  const anchor = state.anchor ?? held(state.written).newest;
  const since = state.since ?? now;
  return { anchor, since, seconds: Math.max(0, (now - since) / 1000) };
}
