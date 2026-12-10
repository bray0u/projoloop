import type { NumberRange } from './values';

export type Curve = 'linear' | 'log';

const FROM_ZERO_RATIO = 1000;

function logOf({ min, max }: NumberRange) {
  if (min > 0) return { base: 0, scale: min, ratio: max / min };
  const scale = (max - min) / (FROM_ZERO_RATIO - 1);
  return { base: min - scale, scale, ratio: FROM_ZERO_RATIO };
}

export function fromLevel(
  level: number,
  range: NumberRange,
  curve: Curve | undefined,
): number {
  if (level === 0) return range.min;
  if (level === 1) return range.max;
  if (curve !== 'log') return range.min + level * (range.max - range.min);
  const { base, scale, ratio } = logOf(range);
  return base + scale * ratio ** level;
}

export function toLevel(
  value: number,
  range: NumberRange,
  curve: Curve | undefined,
): number {
  if (value === range.min) return 0;
  if (value === range.max) return 1;
  if (curve !== 'log') return (value - range.min) / (range.max - range.min);
  const { base, scale, ratio } = logOf(range);
  return Math.log((value - base) / scale) / Math.log(ratio);
}

export function shiftedBy(
  value: number,
  offset: number,
  range: NumberRange,
  curve: Curve | undefined,
): number {
  if (curve !== 'log') return value + offset;
  const level = toLevel(value, range, curve) + offset / (range.max - range.min);
  return fromLevel(Math.min(1, Math.max(0, level)), range, curve);
}
