import {
  clipAt,
  clockOf,
  countsBeats,
  nextStart,
  trackOf,
  type Arrangement,
  type Clip,
} from './arrangements';
import type { Moment } from './launch';
import {
  clipMarks,
  fitted,
  resolved,
  sideLength,
  type Marks,
  type Sides,
  type Transitions,
} from './transitions';

export interface Started {
  at: Moment;
  from: number;
}

export function playedTime(
  arrangement: Pick<Arrangement, 'unit'>,
  started: Started,
  now: Moment,
): number {
  const gone = countsBeats(arrangement.unit)
    ? now.beat - started.at.beat
    : (now.timeMs - started.at.timeMs) / 1000;
  return started.from + Math.max(0, gone);
}

export function placeIn(
  arrangement: Pick<Arrangement, 'length' | 'atEnd'>,
  played: number,
): { time: number; ended: boolean } {
  if (arrangement.atEnd === 'loop') {
    return { time: played % arrangement.length, ended: false };
  }
  const ended = played >= arrangement.length;
  return { time: ended ? arrangement.length : played, ended };
}

export function shownAt(
  arrangement: Arrangement,
  surface: string,
  time: number,
  ended: boolean,
): { scene: string | null; clip: Clip | undefined } | undefined {
  const track = trackOf(arrangement, surface);
  if (track.length === 0) return undefined;
  const clip = ended ? track.at(-1) : clipAt(arrangement, surface, time);
  return { scene: clip?.scene ?? null, clip };
}

const NEAR = 1e-9;

export const beatsPerUnit = (
  arrangement: Pick<Arrangement, 'unit'>,
  bpm: number,
): number => (countsBeats(arrangement.unit) ? 1 : bpm / 60);

export function clipAfter(
  arrangement: Arrangement,
  clip: Clip,
): Clip | undefined {
  const track = trackOf(arrangement, clip.surface);
  const end = clip.start + clip.length;
  const next = track.find((other) => Math.abs(other.start - end) < NEAR);
  if (next) return next;
  const wraps =
    arrangement.atEnd === 'loop' && end >= arrangement.length - NEAR;
  const first = track[0];
  return wraps && first && first.start < NEAR ? first : undefined;
}

export const clipSides = (
  arrangement: Pick<Arrangement, 'unit'>,
  clip: Pick<Clip, 'transitions'>,
  show: Transitions,
): Sides => resolved(clip.transitions, show, clockOf(arrangement.unit));

export function playedSides(
  arrangement: Arrangement,
  clip: Clip,
  show: Transitions,
): Sides {
  const sides = clipSides(arrangement, clip, show);
  const after = clipAfter(arrangement, clip);
  const blends =
    (after && clipSides(arrangement, after, show).start.kind) === 'crossfade';
  const holds =
    arrangement.atEnd === 'hold' &&
    clip.start + clip.length >= arrangement.length - NEAR;
  const end =
    blends || holds ? { ...sides.end, kind: 'cut' as const } : sides.end;
  return fitted({ ...sides, end }, clip.length);
}

export const playedMarks = (
  arrangement: Arrangement,
  clip: Clip,
  show: Transitions,
  bpm: number,
): Marks =>
  clipMarks(
    clip.transitions,
    clipSides(arrangement, clip, show),
    playedSides(arrangement, clip, show),
    bpm,
  );

export function leavingAt(
  arrangement: Arrangement,
  surface: string,
  time: number,
  show: Transitions,
): { since: number; length: number } | undefined {
  const clip = clipAt(arrangement, surface, time);
  if (!clip) return undefined;
  const length = sideLength(playedSides(arrangement, clip, show).end);
  const since = length - (clip.start + clip.length - time);
  return length > 0 && since >= 0 ? { since, length } : undefined;
}

export function takenBackAt(
  arrangement: Arrangement,
  surface: string,
  played: number,
): number {
  const { time } = placeIn(arrangement, played);
  const next = nextStart(arrangement, surface, time);
  if (next !== undefined) return played + next - time;
  const first = trackOf(arrangement, surface)[0];
  if (arrangement.atEnd === 'hold' || !first) return Infinity;
  return played + arrangement.length - time + first.start;
}
