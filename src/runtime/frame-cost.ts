import type { EffectId, LayerId, SourceId } from '../domain/project';
import type { FrameStep } from './frame-plan';

export type CostCanvas =
  | { kind: 'preview' }
  | { kind: 'still' }
  | { kind: 'stage' }
  | { kind: 'output'; destinationId: string; monitor: boolean };

export type DrawOwner =
  | { part: 'clear'; render: string }
  | { part: 'source'; render: string; layerId: LayerId }
  | { part: 'effect'; render: string; effectId: EffectId }
  | { part: 'mask'; render: string; owner: string; index: number }
  | { part: 'blend'; render: string; layerId: LayerId }
  | { part: 'canvas'; canvas: CostCanvas };

export interface DrawTime {
  owner: DrawOwner;
  ms: number;
}

export interface GpuCost {
  draws: DrawTime[];
  betweenMs: number;
}

export interface CoveredLayer {
  render: string;
  layerId: LayerId;
  by: LayerId;
}

export interface FrameCost {
  gpu: GpuCost | 'unavailable' | 'late';
  prepareMs: number;
  behindMs: number;
  uploads: { sourceId: SourceId; ms: number }[];
  covered: CoveredLayer[];
}

export function stepOwner(
  step: Exclude<FrameStep, { draw: 'present' | 'copy' | 'hand' }>,
  render: string,
): DrawOwner {
  switch (step.draw) {
    case undefined:
      return { part: 'clear', render };
    case 'source':
      return { part: 'source', render, layerId: step.layerId };
    case 'effect':
    case 'emit':
      return { part: 'effect', render, effectId: step.effectId };
    case 'mask':
    case 'blur':
    case 'combine':
    case 'mix':
    case 'cut':
      return { part: 'mask', render, owner: step.owner, index: step.index };
    case 'composite':
      return { part: 'blend', render, layerId: step.layerId };
  }
}

const NS_PER_MS = 1_000_000;

function drawSpan(
  stamps: ArrayLike<bigint>,
  index: number,
  untilNext: boolean,
): bigint | undefined {
  const start = stamps[index * 2];
  const end = stamps[index * 2 + 1];
  if (start === undefined || end === undefined || end < start) return undefined;
  const next = untilNext ? stamps[index * 2 + 2] : undefined;
  return (next !== undefined && next > end ? next : end) - start;
}

export function gpuCost(
  owners: readonly DrawOwner[],
  stamps: ArrayLike<bigint>,
  untilNext: ReadonlySet<number> = new Set(),
): GpuCost | undefined {
  const draws: DrawTime[] = [];
  let inDraws = 0n;
  for (const [index, owner] of owners.entries()) {
    const span = drawSpan(stamps, index, untilNext.has(index));
    if (span === undefined) return undefined;
    inDraws += span;
    draws.push({ owner, ms: Number(span) / NS_PER_MS });
  }
  const first = stamps[0];
  const last = stamps[owners.length * 2 - 1];
  if (first === undefined || last === undefined) return { draws, betweenMs: 0 };
  const between = last - first - inDraws;
  return between < 0n
    ? undefined
    : { draws, betweenMs: Number(between) / NS_PER_MS };
}
