import type { DrawOwner } from '../../runtime/frame-cost';
import { groupOf } from './cost-model';

export const PARTS = [
  'sources',
  'effects',
  'outputs',
  'between',
  'prepare',
  'work',
] as const;

export type Part = (typeof PARTS)[number];

export const partOf = (owner: DrawOwner): Part => groupOf(owner);

export function barScale(shares: readonly number[]): number {
  const largest = Math.max(0, ...shares);
  return Math.min(100, Math.max(5, Math.ceil(largest / 5) * 5));
}

export interface GraphColumn {
  ms: number;
  over: boolean;
}

export function graphColumns(
  frames: readonly number[],
  budget: number,
  slots: number,
): GraphColumn[] {
  const count = Math.min(frames.length, slots);
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor((index * frames.length) / count);
    const to = Math.floor(((index + 1) * frames.length) / count);
    const ms = Math.max(...frames.slice(from, to));
    return { ms, over: ms > budget };
  });
}

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

export function graphScale(
  worst: number,
  budget: number,
): { top: number; ticks: number[] } {
  const top = Math.max(worst, budget) * 1.25;
  const step = STEPS.find((each) => top / each <= 4) ?? top;
  const count = Math.floor(top / step) + 1;
  return { top, ticks: Array.from({ length: count }, (_, at) => at * step) };
}

export interface Segment {
  part: Part;
  left: number;
  width: number;
}

export function frameBar(
  parts: readonly { part: Part; ms: number }[],
  budget: number,
): {
  segments: Segment[];
  mark: number;
  overrun: { left: number; width: number } | undefined;
} {
  const total = parts.reduce((sum, { ms }) => sum + ms, 0);
  const track = Math.max(total, budget) * 1.1;
  const percent = (ms: number) => (ms / track) * 100;
  let start = 0;
  const segments = parts.map(({ part, ms }) => {
    const segment = { part, left: percent(start), width: percent(ms) };
    start += ms;
    return segment;
  });
  const mark = percent(budget);
  return {
    segments,
    mark,
    overrun:
      total > budget
        ? { left: mark, width: percent(total - budget) }
        : undefined,
  };
}
