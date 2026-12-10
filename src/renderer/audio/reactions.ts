import type { Reaction } from '../../domain/definitions/audio';
import type { ParameterSpec } from '../../domain/parameters';
import { BEATS_PER_BAR } from '../../domain/timeline';

export interface Envelope {
  value: number;
  peak: number;
  time: number;
}

export function restingEnvelope(time: number): Envelope {
  return { value: 0, peak: -Infinity, time };
}

export function stepEnvelope(
  envelope: Envelope,
  target: number,
  time: number,
  shape: Pick<Reaction, 'attack' | 'hold' | 'release'>,
): Envelope {
  const elapsed = Math.max(0, time - envelope.time);
  const { value } = envelope;
  if (target >= value) {
    const rise = shape.attack === 0 ? Infinity : elapsed / shape.attack;
    const next = Math.min(target, value + rise);
    return { value: next, peak: time, time };
  }
  const holding = time - envelope.peak < shape.hold;
  if (holding) return { ...envelope, time };
  const releaseStart = Math.max(envelope.time, envelope.peak + shape.hold);
  const falling = Math.max(0, time - releaseStart);
  const fall = shape.release === 0 ? Infinity : falling / shape.release;
  return { value: Math.max(target, value - fall), peak: envelope.peak, time };
}

export function rampValue(position: number, bars: number): number {
  const length = bars * BEATS_PER_BAR;
  return (((position % length) + length) % length) / length;
}

export const ONSET_RATIO = 1.5;
export const ONSET_FLOOR = 0.004;
export const ONSET_GAP_MS = 100;
const ONSET_HISTORY = 43;

export function createOnsetPicker() {
  const history: number[] = [];
  let last = -Infinity;
  return (flux: number, time: number): boolean => {
    const sorted = [...history].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    history.push(flux);
    if (history.length > ONSET_HISTORY) history.shift();
    const onset =
      flux > ONSET_FLOOR &&
      flux > median * ONSET_RATIO &&
      time - last >= ONSET_GAP_MS;
    if (onset) last = time;
    return onset;
  };
}

export function offsetOf(
  reaction: Pick<Reaction, 'depth' | 'direction'>,
  spec: Pick<ParameterSpec, 'range'>,
  value: number,
): number {
  const span = (spec.range.max - spec.range.min) * reaction.depth;
  switch (reaction.direction) {
    case 'up':
      return span * value;
    case 'down':
      return -span * value;
    case 'both':
      return span * (value - 0.5);
  }
}

export function sumOffsets(
  contributions: readonly { setting: string; offset: number }[],
): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const { setting, offset } of contributions) {
    sums[setting] = (sums[setting] ?? 0) + offset;
  }
  return sums;
}
