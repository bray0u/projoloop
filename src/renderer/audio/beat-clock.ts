import { BEATS_PER_BAR } from '../../domain/timeline';

export interface Clock {
  bpm: number;
  anchor: number;
}

export { BEATS_PER_BAR };

export const TAP_GAP = 2000;
export const TAP_WINDOW = 8;

export const beatLength = (bpm: number) => 60_000 / bpm;

export function beatPosition(clock: Clock, now: number): number {
  return (now - clock.anchor) / beatLength(clock.bpm);
}

export function timeOfBeat(clock: Clock, beat: number): number {
  return clock.anchor + beat * beatLength(clock.bpm);
}

export function withTempo(clock: Clock, bpm: number, now: number): Clock {
  const position = beatPosition(clock, now);
  return { bpm, anchor: now - position * beatLength(bpm) };
}

export function withDownbeat(clock: Clock, now: number): Clock {
  const bar =
    Math.round(beatPosition(clock, now) / BEATS_PER_BAR) * BEATS_PER_BAR;
  return { bpm: clock.bpm, anchor: now - bar * beatLength(clock.bpm) };
}

export function addTap(taps: readonly number[], now: number): number[] {
  const last = taps.at(-1);
  if (last === undefined || now - last > TAP_GAP || now <= last) return [now];
  return [...taps, now].slice(-TAP_WINDOW);
}

export function tappedTempo(
  taps: readonly number[],
): { bpm: number; lastBeat: number } | undefined {
  const count = taps.length;
  if (count < 2) return undefined;
  const meanIndex = (count - 1) / 2;
  const meanTime = taps.reduce((sum, tap) => sum + tap, 0) / count;
  let covariance = 0;
  let variance = 0;
  taps.forEach((tap, index) => {
    covariance += (index - meanIndex) * (tap - meanTime);
    variance += (index - meanIndex) ** 2;
  });
  const interval = covariance / variance;
  return {
    bpm: 60_000 / interval,
    lastBeat: meanTime + (count - 1 - meanIndex) * interval,
  };
}

export function withTaps(
  clock: Clock,
  tapped: { bpm: number; lastBeat: number },
): Clock {
  const beat = Math.round(beatPosition(clock, tapped.lastBeat));
  return {
    bpm: tapped.bpm,
    anchor: tapped.lastBeat - beat * beatLength(tapped.bpm),
  };
}

export function savedBpm(
  bpm: number,
  range: { min: number; max: number },
): number {
  const rounded = Math.round(bpm * 10) / 10;
  return Math.min(range.max, Math.max(range.min, rounded));
}

export interface DetectedBeat {
  bpm: number;
  beat: number;
}

export const PHASE_PULL = 0.5;
export const MAX_PULL = 0.1;

export function followed(
  clock: Clock,
  detected: DetectedBeat,
  time: number,
  locked: boolean,
  period = 1,
): Clock {
  const position = beatPosition(clock, time);
  const wanted = (time - detected.beat) / beatLength(detected.bpm);
  let error = wanted - position;
  error -= Math.round(error / period) * period;
  if (!locked) {
    const forward = error < 0 ? error + period : error;
    return {
      bpm: detected.bpm,
      anchor: time - (position + forward) * beatLength(detected.bpm),
    };
  }
  const pull = Math.max(-MAX_PULL, Math.min(MAX_PULL, PHASE_PULL * error));
  return withTempo(clock, detected.bpm * (1 + pull), time);
}
