import type { SourceId } from '../../domain/project';
import type {
  CoveredLayer,
  DrawOwner,
  FrameCost,
  GpuCost,
} from '../../runtime/frame-cost';
import { sourceRate, type SourceSample } from './source-meter';
import { WORKS, type Work } from './work-meter';

export type Measured = number | 'unavailable' | 'idle' | 'late';

const timedOf = (frames: readonly FrameCost[]): GpuCost[] =>
  frames.flatMap(({ gpu }) => (typeof gpu === 'object' ? [gpu] : []));

function untimedReason(
  frames: readonly FrameCost[],
): 'idle' | 'unavailable' | 'late' | undefined {
  if (frames.length === 0) return 'idle';
  if (frames.some(({ gpu }) => gpu === 'unavailable')) return 'unavailable';
  return timedOf(frames).length === 0 ? 'late' : undefined;
}

export type Group = 'sources' | 'effects' | 'outputs';

export function groupOf(owner: DrawOwner): Group {
  if (owner.part === 'effect' || owner.part === 'mask') return 'effects';
  return owner.part === 'canvas' ? 'outputs' : 'sources';
}

export interface WindowSample {
  elapsedMs: number;
  budgetMs: number;
  workMs: Record<Work, number>;
  sources: readonly SourceSample[];
}

export interface MediaCost {
  sourceId: SourceId;
  arriving: number;
  rate: number | undefined;
  skipped: number;
  ownMs: number;
}

export interface Totals {
  frames: number;
  budgetMs: number;
  total: Measured;
  sources: Measured;
  effects: Measured;
  outputs: Measured;
  between: Measured;
  prepare: Measured;
  behind: Measured;
  work: number;
  media: MediaCost[];
}

const sum = (numbers: readonly number[]) =>
  numbers.reduce((total, value) => total + value, 0);

const mean = (numbers: readonly number[]) =>
  numbers.length === 0 ? 0 : sum(numbers) / numbers.length;

function workPerFrame({ workMs, elapsedMs, budgetMs }: WindowSample): number {
  if (elapsedMs <= 0) return 0;
  return (sum(WORKS.map((name) => workMs[name])) / elapsedMs) * budgetMs;
}

function mediaCosts(
  frames: readonly FrameCost[],
  { sources, elapsedMs }: WindowSample,
): MediaCost[] {
  const uploads = new Map<SourceId, number>();
  for (const { sourceId, ms } of frames.flatMap((frame) => frame.uploads)) {
    uploads.set(sourceId, (uploads.get(sourceId) ?? 0) + ms);
  }
  return sources
    .filter((source) => source.frames > 0)
    .map((source) => ({
      sourceId: source.sourceId,
      arriving: elapsedMs > 0 ? (source.frames * 1000) / elapsedMs : 0,
      rate: sourceRate(source),
      skipped: source.skipped,
      ownMs:
        (source.ownMs + (uploads.get(source.sourceId) ?? 0)) / source.frames,
    }));
}

function groupTime(frames: readonly FrameCost[], group: Group): Measured {
  return (
    untimedReason(frames) ??
    mean(
      timedOf(frames).map((gpu) =>
        sum(
          gpu.draws
            .filter(({ owner }) => groupOf(owner) === group)
            .map(({ ms }) => ms),
        ),
      ),
    )
  );
}

function betweenTime(frames: readonly FrameCost[]): Measured {
  return (
    untimedReason(frames) ?? mean(timedOf(frames).map((gpu) => gpu.betweenMs))
  );
}

const measuredSum = (parts: readonly Measured[]): Measured =>
  parts.find((part) => typeof part !== 'number') ??
  sum(parts as readonly number[]);

export function totals(
  frames: readonly FrameCost[],
  window: WindowSample,
): Totals {
  const sources = groupTime(frames, 'sources');
  const effects = groupTime(frames, 'effects');
  const outputs = groupTime(frames, 'outputs');
  const between = betweenTime(frames);
  const meanOf = (of: (frame: FrameCost) => number): Measured =>
    frames.length === 0 ? 'idle' : mean(frames.map(of));
  const prepare = meanOf((frame) => frame.prepareMs);
  const work = workPerFrame(window);
  return {
    frames: frames.length,
    budgetMs: window.budgetMs,
    total: measuredSum([sources, effects, outputs, between, prepare, work]),
    sources,
    effects,
    outputs,
    between,
    prepare,
    behind: meanOf((frame) => frame.behindMs),
    work,
    media: mediaCosts(frames, window),
  };
}

export interface Stat {
  median: number;
  worst: number;
}

export function stat(values: readonly number[]): Stat {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return { median, worst: sorted.at(-1) ?? 0 };
}

const statOf = (
  frames: readonly FrameCost[],
  of: (frame: FrameCost) => number,
): Stat | undefined => (frames.length === 0 ? undefined : stat(frames.map(of)));

export const farBehind = (ms: number, budget: number): boolean =>
  ms >= 1.5 * budget;

export interface CostLine extends Stat {
  owner: DrawOwner;
}

export function ownerKey(owner: DrawOwner): string {
  switch (owner.part) {
    case 'clear':
      return `clear/${owner.render}`;
    case 'source':
    case 'blend':
      return `${owner.part}/${owner.render}/${owner.layerId}`;
    case 'effect':
      return `${owner.part}/${owner.render}/${owner.effectId}`;
    case 'mask':
      return `mask/${owner.render}/${owner.owner}/${String(owner.index)}`;
    case 'canvas':
      return owner.canvas.kind === 'output'
        ? `canvas/output/${owner.canvas.destinationId}/${String(owner.canvas.monitor)}`
        : `canvas/${owner.canvas.kind}`;
  }
}

export interface CaptureResult {
  frames: number;
  budgetMs: number;
  outputs: boolean;
  lines: CostLine[] | 'unavailable' | 'late';
  between: Stat | undefined;
  frame: (Stat & { times: number[] }) | undefined;
  prepare: Stat | undefined;
  behind: Stat | undefined;
  work: number;
  media: MediaCost[];
  covered: CoveredLayer[];
}

function coveredIn(
  frames: readonly FrameCost[],
  keep: (owner: DrawOwner) => boolean,
): CoveredLayer[] {
  const found = new Map<string, CoveredLayer>();
  for (const { covered } of frames) {
    for (const layer of covered) {
      const { render, layerId } = layer;
      if (keep({ part: 'blend', render, layerId })) {
        found.set(`${render}/${layerId}`, layer);
      }
    }
  }
  return [...found.values()];
}

const drewOutput = ({ gpu }: FrameCost): boolean =>
  typeof gpu === 'object' &&
  gpu.draws.some(
    ({ owner }) => owner.part === 'canvas' && owner.canvas.kind === 'output',
  );

function add(times: Map<string, number>, key: string, ms: number): void {
  times.set(key, (times.get(key) ?? 0) + ms);
}

function keptTimes(
  frames: readonly GpuCost[],
  keep: (owner: DrawOwner) => boolean,
) {
  const lines = new Map<string, { owner: DrawOwner; times: number[] }>();
  const perFrame: number[] = [];
  for (const { draws, betweenMs } of frames) {
    const inFrame = new Map<string, number>();
    for (const { owner, ms } of draws.filter((draw) => keep(draw.owner))) {
      const key = ownerKey(owner);
      if (!lines.has(key)) lines.set(key, { owner, times: [] });
      add(inFrame, key, ms);
    }
    for (const [key, ms] of inFrame) lines.get(key)?.times.push(ms);
    perFrame.push(sum([...inFrame.values()]) + betweenMs);
  }
  return {
    lines: [...lines.values()].map(({ owner, times }) => ({
      owner,
      ...stat(times),
    })),
    perFrame,
  };
}

function gpuResult(
  frames: readonly FrameCost[],
  keep: (owner: DrawOwner) => boolean,
): Pick<CaptureResult, 'lines' | 'between' | 'frame'> {
  const reason = untimedReason(frames);
  if (reason !== undefined) {
    return {
      lines: reason === 'idle' ? [] : reason,
      between: undefined,
      frame: undefined,
    };
  }
  const timed = timedOf(frames);
  const { lines, perFrame } = keptTimes(timed, keep);
  const between = stat(timed.map((gpu) => gpu.betweenMs));
  return {
    lines,
    between,
    frame: {
      median: sum(lines.map((line) => line.median)) + between.median,
      worst: stat(perFrame).worst,
      times: perFrame,
    },
  };
}

export function captureResult(
  all: readonly FrameCost[],
  window: WindowSample,
  keep: (owner: DrawOwner) => boolean = () => true,
): CaptureResult {
  const frames = all.filter(
    ({ gpu }) =>
      typeof gpu !== 'object' || gpu.draws.some(({ owner }) => keep(owner)),
  );
  return {
    frames: frames.length,
    budgetMs: window.budgetMs,
    outputs: all.some(drewOutput),
    prepare: statOf(frames, (frame) => frame.prepareMs),
    behind: statOf(frames, (frame) => frame.behindMs),
    work: workPerFrame(window),
    media: mediaCosts(all, window),
    covered: coveredIn(frames, keep),
    ...gpuResult(frames, keep),
  };
}
