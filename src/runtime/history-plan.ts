import type { Effect, EffectId } from '../domain/project';
import { emitterFile, historyFile } from '../effects';
import { EMITTER_BYTES } from '../effects/emitter';
import type { HistoryState, HistoryWork } from '../effects/history';
import { WINDOW_PIXEL_BYTES, windowExtent } from '../effects/window';
import { plannedEffects } from './frame-plan';
import type { MaskStack } from './mask-plan';
import type { RenderPlan } from './render-plan';

interface Extent {
  width: number;
  height: number;
}

export interface HistoryPass {
  effectId: EffectId;
  kind: 'history';
  definition: string;
  signature: string;
  parameters: Effect['parameters'];
  masks?: MaskStack;
}

export { HISTORY_UNIFORM_FLOATS, type HistoryState } from '../effects/history';

export const FIRST_FRAME_SECONDS = 1 / 60;
const LONGEST_FRAME_SECONDS = 0.1;

export const WORKING_FORMAT: GPUTextureFormat = 'rgba16float';
export const WORKING_PIXEL_BYTES = 8;

export function keptBytes(definition: string, extent: Extent): number {
  return emitterFile(definition)
    ? EMITTER_BYTES
    : historyBytes(definition, extent);
}

export function historyFrames(definition: string): number {
  return historyFile(definition)?.frames ?? 0;
}

export function historyBytes(definition: string, extent: Extent): number {
  const frames = historyFrames(definition);
  if (historyFile(definition)?.store === 'window') {
    const { width, height } = windowExtent(extent);
    return frames * width * height * WINDOW_PIXEL_BYTES;
  }
  return frames * extent.width * extent.height * WORKING_PIXEL_BYTES;
}

export const DEFAULT_PER_BEAT = 0.5;

export function frameSeconds(
  lastMs: number | undefined,
  nowMs: number,
): number {
  if (lastMs === undefined) return FIRST_FRAME_SECONDS;
  return Math.min(LONGEST_FRAME_SECONDS, Math.max(0, (nowMs - lastMs) / 1000));
}

export function freshHistory(): HistoryState {
  return {
    seeded: false,
    written: 0,
    frozen: false,
    releasedAt: undefined,
    last: undefined,
    carry: 0,
    anchor: undefined,
    since: undefined,
  };
}

export interface HistoryStep extends Required<
  Omit<HistoryWork, 'state' | 'window'>
> {
  window: HistoryWork['window'];
  state: HistoryState;
}

const slots = (count: number) => Array.from({ length: count }, (_, i) => i);

export function historyStep(
  pass: HistoryPass,
  state: HistoryState,
  now: number,
  extent: Extent,
  perBeat = DEFAULT_PER_BEAT,
): HistoryStep {
  return stepOf(pass, state, { now, extent, perBeat, held: false });
}

function stepOf(
  pass: HistoryPass,
  state: HistoryState,
  {
    now,
    extent,
    perBeat,
    held,
  }: { now: number; extent: Extent; perBeat: number; held: boolean },
): HistoryStep {
  const file = historyFile(pass.definition);
  if (!file) throw new Error(`No history effect ${pass.definition}.`);
  const work = file.step(pass.parameters, {
    state,
    now,
    seconds: frameSeconds(state.last, now),
    aspect: extent.width / extent.height,
    perBeat,
    held,
  });
  return {
    before: work.before ?? (state.seeded ? [] : slots(file.frames)),
    read: work.read,
    after: work.after,
    uniforms: work.uniforms,
    window: work.window,
    state: { ...state, seeded: true, last: now, ...work.state },
  };
}

export function heldStep(
  pass: HistoryPass,
  state: HistoryState,
  extent: Extent,
  perBeat = DEFAULT_PER_BEAT,
): HistoryStep {
  const next = (state.last ?? 0) + FIRST_FRAME_SECONDS * 1000;
  const work = stepOf(pass, state, { now: next, extent, perBeat, held: true });
  return { ...work, before: [], after: undefined, state };
}

export function historySignature(
  layer: {
    source: { id: string; definitionId: string; media: readonly string[] };
    effects: readonly { id: string }[];
  },
  index: number,
  { width, height }: Extent,
): string {
  const { source } = layer;
  return JSON.stringify([
    index,
    layer.effects.slice(0, index).map((effect) => effect.id),
    source.id,
    source.definitionId,
    source.media,
    width,
    height,
  ]);
}

export function steadyFrames(plans: readonly RenderPlan[]): boolean {
  const remembers = (masks: MaskStack | undefined) =>
    masks?.draws.some((draw) => draw.remembers) === true;
  return plans.some(
    (plan) =>
      plan.layers.some(
        (layer) =>
          remembers(layer.masks) ||
          (layer.source.kind === 'picture' &&
            layer.source.shader !== undefined),
      ) ||
      plannedEffects(plan).some(
        (effect) => effect.kind !== 'plain' || remembers(effect.masks),
      ),
  );
}

export function resets(
  id: string,
  {
    effects,
    keys,
  }: {
    effects?: readonly string[] | undefined;
    keys?: readonly string[] | undefined;
  },
): boolean {
  if (effects === undefined && keys === undefined) return true;
  const [effect = id, key] = id.split('~');
  return (
    (effects?.includes(effect) ?? false) ||
    (key !== undefined && (keys?.includes(key) ?? false))
  );
}
