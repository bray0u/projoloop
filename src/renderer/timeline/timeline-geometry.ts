import type { ParameterSpec } from '../../domain/parameters';
import { fromLevel, toLevel } from '../../domain/curves';
import {
  BEATS_PER_BAR,
  laneValue,
  wrapBeat,
  type Lane,
  type TargetKind,
  type TimelineValue,
} from '../../domain/timeline';
import { tidyNumber } from '../ui/field-formats';

export const SNAPS = ['bar', 'beat', '1/2', '1/4', '1/8'] as const;
export type Snap = (typeof SNAPS)[number];
export const DEFAULT_SNAP: Snap = '1/4';

export const SNAP_BEATS: Record<Snap, number> = {
  bar: BEATS_PER_BAR,
  beat: 1,
  '1/2': 0.5,
  '1/4': 0.25,
  '1/8': 0.125,
};

export function snapped(beat: number, snap: Snap, free: boolean): number {
  if (free) return beat;
  const step = SNAP_BEATS[snap];
  return Math.round(beat / step) * step;
}

export interface View {
  ppb: number;
  scroll: number;
}

export const MIN_PPB = 2;
export const MAX_PPB = 400;

export const beatX = (beat: number, cycle: number, view: View): number =>
  (beat + cycle) * view.ppb - view.scroll;

export const xBeat = (x: number, cycle: number, view: View): number =>
  (x + view.scroll) / view.ppb - cycle;

export function clampView(view: View, cycle: number, width: number): View {
  const ppb = Math.min(MAX_PPB, Math.max(MIN_PPB, view.ppb));
  const end = Math.max(0, 3 * cycle * ppb - width);
  return { ppb, scroll: Math.min(end, Math.max(0, view.scroll)) };
}

export function fitView(width: number, cycle: number): View {
  const span = width / 1.1;
  const ppb = span / cycle;
  return { ppb, scroll: cycle * ppb - (width - span) / 2 };
}

export function zoomed(
  view: View,
  factor: number,
  x: number,
  cycle: number,
): View {
  const beat = xBeat(x, cycle, view);
  const ppb = Math.min(MAX_PPB, Math.max(MIN_PPB, view.ppb * factor));
  return { ppb, scroll: (beat + cycle) * ppb - x };
}

export function levelOf(value: TimelineValue, kind: TargetKind): number {
  switch (kind.type) {
    case 'number': {
      const { range, curve } = kind.spec;
      return typeof value === 'number' ? toLevel(value, range, curve) : 0;
    }
    case 'switch':
      return value === true ? 1 : 0;
    case 'choice': {
      const index = kind.choices.findIndex((choice) => choice === value);
      return kind.choices.length < 2
        ? 0
        : Math.max(0, index) / (kind.choices.length - 1);
    }
  }
}

const PAD = 10;

export const levelY = (level: number, height: number): number =>
  PAD + (1 - level) * (height - 2 * PAD);

export function yLevel(y: number, height: number): number {
  const level = 1 - (y - PAD) / (height - 2 * PAD);
  return Math.min(1, Math.max(0, level));
}

export const levelNumber = (
  level: number,
  { range, curve }: Pick<ParameterSpec, 'range' | 'curve'>,
): number => fromLevel(level, range, curve);

export function levelValue(level: number, kind: TargetKind): TimelineValue {
  switch (kind.type) {
    case 'number':
      return levelNumber(level, kind.spec);
    case 'switch':
      return level >= 0.5;
    case 'choice': {
      const last = kind.choices.length - 1;
      return kind.choices[Math.round(level * Math.max(0, last))] ?? '';
    }
  }
}

export function curvePath(
  lane: Pick<Lane, 'points'>,
  kind: TargetKind,
  cycle: number,
  view: View,
  size: { width: number; height: number },
): string {
  const from = xBeat(0, cycle, view);
  const to = xBeat(size.width, cycle, view);
  const beats = new Set<number>();
  const step = 4 / view.ppb;
  for (let beat = from; beat < to; beat += step) beats.add(beat);
  beats.add(to);
  for (
    let start = Math.floor(from / cycle) * cycle;
    start < to;
    start += cycle
  ) {
    for (const point of lane.points) {
      const at = start + point.beat;
      if (at < from || at > to) continue;
      beats.add(at);
      beats.add(at - 1e-6);
    }
  }
  const y = (beat: number) =>
    levelY(levelOf(laneValue(lane, beat, cycle, kind), kind), size.height);
  return [...beats]
    .toSorted((a, b) => a - b)
    .map((beat, index) => {
      const x = Number(beatX(beat, cycle, view).toFixed(2));
      return `${index === 0 ? 'M' : 'L'}${String(x)} ${y(beat).toFixed(2)}`;
    })
    .join(' ');
}

export interface Tick {
  x: number;
  kind: 'bar' | 'beat';
  label: string;
  faded: boolean;
}

export function rulerTicks(cycle: number, view: View, width: number): Tick[] {
  const beats = view.ppb >= 8;
  const bars = view.ppb * BEATS_PER_BAR >= 24;
  const from = Math.max(-cycle, Math.ceil(xBeat(0, cycle, view)));
  const to = Math.min(2 * cycle, Math.floor(xBeat(width, cycle, view)));
  const ticks: Tick[] = [];
  for (let beat = from; beat <= to; beat++) {
    const inCycle = wrapBeat(beat, cycle);
    const bar = inCycle % BEATS_PER_BAR === 0;
    if (bar ? !bars && inCycle !== 0 : !beats) continue;
    ticks.push({
      x: beatX(beat, cycle, view),
      kind: bar ? 'bar' : 'beat',
      label: bar ? String(inCycle / BEATS_PER_BAR + 1) : '',
      faded: beat < 0 || beat >= cycle,
    });
  }
  return ticks;
}

export const beatNumber = (beat: number): string => tidyNumber(beat + 1);
