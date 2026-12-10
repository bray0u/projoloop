import { BEATS_PER_BAR } from '../../domain/timeline';
import type { ArrangeUnit } from '../../domain/arrangements';
import type { FieldFormat } from '../ui/field-formats';
import { tidyNumber } from '../ui/field-formats';

export interface TimeView {
  pps: number;
  scroll: number;
}

const MIN_PPS = 0.5;
const MAX_PPS = 400;

export const timeX = (time: number, view: TimeView) =>
  time * view.pps - view.scroll;

export const xTime = (x: number, view: TimeView) =>
  (x + view.scroll) / view.pps;

export function clampTime(
  view: TimeView,
  length: number,
  width: number,
): TimeView {
  const pps = Math.min(MAX_PPS, Math.max(MIN_PPS, view.pps));
  const end = Math.max(0, length * pps - width);
  return { pps, scroll: Math.min(end, Math.max(0, view.scroll)) };
}

export function fitTime(width: number, length: number): TimeView {
  return { pps: Math.max(MIN_PPS, width / length), scroll: 0 };
}

export function zoomedTime(
  view: TimeView,
  factor: number,
  x: number,
  length: number,
  width: number,
): TimeView {
  const time = xTime(x, view);
  const pps = view.pps * factor;
  return clampTime({ pps, scroll: time * pps - x }, length, width);
}

export interface SnapStep {
  id: string;
  step: number;
}

export const SNAP_STEPS: Record<
  ArrangeUnit,
  readonly [SnapStep, ...SnapStep[]]
> = {
  bars: [
    { id: 'bar', step: BEATS_PER_BAR },
    { id: 'beat', step: 1 },
    { id: '1/2', step: 0.5 },
    { id: '1/4', step: 0.25 },
  ],
  seconds: [
    { id: '10 s', step: 10 },
    { id: '1 s', step: 1 },
    { id: '1/2 s', step: 0.5 },
    { id: '1/10 s', step: 0.1 },
  ],
  minutes: [
    { id: '1 min', step: 60 },
    { id: '10 s', step: 10 },
    { id: '1 s', step: 1 },
  ],
};

export const DEFAULT_SNAP: Record<ArrangeUnit, string> = {
  bars: 'bar',
  seconds: '1 s',
  minutes: '10 s',
};

export function snapStep(unit: ArrangeUnit, id: string): number {
  const steps = SNAP_STEPS[unit];
  return (steps.find((entry) => entry.id === id) ?? steps[0]).step;
}

export const finestStep = (unit: ArrangeUnit): number =>
  Math.min(...SNAP_STEPS[unit].map((entry) => entry.step));

export function snapTime(time: number, step: number, free = false): number {
  const at = free ? time : Math.round(time / step) * step;
  return Math.max(0, at);
}

const SIDE_STEP_SECONDS = 1;

export function sideStep(unit: ArrangeUnit, step: number): number {
  return unit === 'bars' ? step : Math.min(step, SIDE_STEP_SECONDS);
}

export function sideText(unit: ArrangeUnit, length: number): string {
  const shown = Number(length.toFixed(2));
  if (unit !== 'bars') return `${String(shown)} s`;
  return `${String(shown)} ${shown === 1 ? 'beat' : 'beats'}`;
}

export function clockText(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const whole = Math.floor(tenths / 10);
  const rest = tenths % 10;
  const minutes = Math.floor(whole / 60);
  const secs = String(whole % 60).padStart(2, '0');
  return `${String(minutes)}:${secs}${rest > 0 ? `.${String(rest)}` : ''}`;
}

export function barBeatText(beats: number): string {
  const bar = Math.floor(beats / BEATS_PER_BAR) + 1;
  const beat = beats - (bar - 1) * BEATS_PER_BAR + 1;
  return `${String(bar)}.${tidyNumber(beat)}`;
}

function parseBarBeat(typed: string): number | undefined {
  const match = /^(\d+)(?:\.(\d+(?:\.\d+)?))?$/.exec(typed.trim());
  if (!match) return undefined;
  const bar = Number(match[1]);
  const beat = match[2] === undefined ? 1 : Number(match[2]);
  if (bar < 1 || beat < 1 || beat >= BEATS_PER_BAR + 1) return undefined;
  return (bar - 1) * BEATS_PER_BAR + beat - 1;
}

function parseClock(typed: string): number | undefined {
  const trimmed = typed.trim();
  const match = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(trimmed);
  if (match) {
    const seconds = Number(match[2]);
    return seconds < 60 ? Number(match[1]) * 60 + seconds : undefined;
  }
  const minutes = Number(trimmed);
  return trimmed === '' || !Number.isFinite(minutes) ? undefined : minutes * 60;
}

function plainNumber(scale: number): FieldFormat<number> {
  return {
    format: (value) => tidyNumber(value / scale),
    parse(typed) {
      const trimmed = typed.trim();
      const value = Number(trimmed);
      return trimmed === '' || !Number.isFinite(value)
        ? undefined
        : value * scale;
    },
  };
}

export function placeFormat(unit: ArrangeUnit): FieldFormat<number> {
  if (unit === 'bars') return { format: barBeatText, parse: parseBarBeat };
  if (unit === 'seconds') return plainNumber(1);
  return { format: clockText, parse: parseClock };
}

export function spanFormat(unit: ArrangeUnit): FieldFormat<number> {
  if (unit === 'bars') return plainNumber(BEATS_PER_BAR);
  return placeFormat(unit);
}

export function unitWord(unit: ArrangeUnit): string | undefined {
  if (unit === 'bars') return 'bars';
  return unit === 'seconds' ? 's' : undefined;
}

export const withUnit = (name: string, unit: string | undefined) =>
  unit ? `${name} (${unit})` : name;

export function lengthText(unit: ArrangeUnit, length: number): string {
  if (unit !== 'bars') return clockText(length);
  const bars = length / BEATS_PER_BAR;
  return `${tidyNumber(bars)} ${bars === 1 ? 'bar' : 'bars'}`;
}

export interface TimeTick {
  x: number;
  label: string;
}

const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];
const LABEL_ROOM = 48;

function inView(length: number, view: TimeView, width: number) {
  return {
    first: Math.max(0, xTime(0, view)),
    last: Math.min(length, xTime(width, view)),
  };
}

function barMarks(length: number, view: TimeView, width: number): TimeTick[] {
  const { first, last } = inView(length, view, width);
  let every = 1;
  while (every * BEATS_PER_BAR * view.pps < 24) every *= 2;
  const marks: TimeTick[] = [];
  const from = Math.floor(first / BEATS_PER_BAR / every) * every;
  for (let bar = from; bar * BEATS_PER_BAR < last; bar += every) {
    const x = timeX(bar * BEATS_PER_BAR, view);
    if (x >= 0) marks.push({ x, label: String(bar + 1) });
  }
  return marks;
}

function timeMarks(length: number, view: TimeView, width: number): TimeTick[] {
  const { first, last } = inView(length, view, width);
  const step =
    TIME_STEPS.find((seconds) => seconds * view.pps >= LABEL_ROOM) ?? 3600;
  const marks: TimeTick[] = [];
  for (let time = Math.floor(first / step) * step; time < last; time += step) {
    const x = timeX(time, view);
    if (x >= 0) marks.push({ x, label: clockText(time) });
  }
  return marks;
}

export function rulerMarks(
  unit: ArrangeUnit,
  length: number,
  view: TimeView,
  width: number,
): TimeTick[] {
  return unit === 'bars'
    ? barMarks(length, view, width)
    : timeMarks(length, view, width);
}
