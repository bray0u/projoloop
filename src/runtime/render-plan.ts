import type { BlendMode } from '../domain/blend';
import { effectFile } from '../effects';
import { IDENTITY } from '../domain/curve-points';
import {
  settingFloats,
  shaderNumbers,
  type EffectFile,
  type PlainEffect,
} from '../effects/format';
import { CAMERA_DEFINITION_ID } from '../domain/definitions/camera';
import {
  mediaOf,
  type Effect,
  type EffectId,
  type Fit,
  type LayerId,
  type Mask,
  type Source,
  type SourceId,
} from '../domain/project';
import {
  RENDER_QUALITY_DEFAULT,
  type RenderQuality,
} from '../domain/render-quality';
import type { RenderLayer, RenderSnapshot } from '../domain/render-snapshot';
import { historySignature, type HistoryPass } from './history-plan';
import { maskStack, type MaskStack } from './mask-plan';
import { feedOrder, readsOf } from '../domain/second-pictures';
import { packGradientUniforms } from './gradient-uniforms';
import { packSolidColorUniforms } from './solid-color-uniforms';
import { shaderDraw, shaderLayerReads, type ShaderDraw } from './shader-plan';

export type EffectPass =
  | {
      effectId: EffectId;
      kind: 'plain';
      definition: string;
      uniforms: Float32Array<ArrayBuffer>;
      masks?: MaskStack;
      soft?: SoftPass;
      file?: string;
      second?: LayerId;
    }
  | HistoryPass
  | EmitterPass;

export interface EmitterPass {
  effectId: EffectId;
  kind: 'emitter';
  definition: string;
  signature: string;
  parameters: Effect['parameters'];
  masks?: MaskStack;
  second?: LayerId;
}

export interface SoftPass {
  shrinks: number;
  width: number;
  reach: number;
}

const SOFT_NARROWEST: Record<RenderQuality, number> = {
  high: 2,
  balanced: 1.5,
};

const SOFT_SHRINKS = 5;

const filtersVariance = (shrinks: number) =>
  shrinks > 0 ? (1 - 3 * 4 ** -shrinks) / 4 + 1 / 3 : 0;

export function softPass(
  radius: number,
  extent: RenderSnapshot['extent'],
  quality: RenderQuality,
): SoftPass {
  const whole = (radius * extent.height) / 2;
  let shrinks = 0;
  while (
    shrinks < SOFT_SHRINKS &&
    whole / 2 ** (shrinks + 1) >= SOFT_NARROWEST[quality]
  ) {
    shrinks++;
  }
  const small = whole / 2 ** shrinks;
  const width = Math.sqrt(
    Math.max(0, small * small - filtersVariance(shrinks)),
  );
  return { shrinks, width, reach: Math.ceil(3 * width) };
}

function softOf(
  file: PlainEffect,
  parameters: Effect['parameters'],
  extent: RenderSnapshot['extent'],
  quality: RenderQuality,
): { soft?: SoftPass } {
  if (!file.soft) return {};
  const radius = Number(parameters[file.soft.radius]);
  return { soft: softPass(radius, extent, quality) };
}

export function plainUniformFloats(effect: PlainEffect): number {
  return settingFloats(effect) + (effect.table?.rows ?? 0) * 4;
}

export function packPlainUniforms(
  effect: PlainEffect,
  parameters: Effect['parameters'],
  points?: Effect['points'],
): Float32Array<ArrayBuffer> {
  const data = new Float32Array(plainUniformFloats(effect));
  data.set(shaderNumbers(effect, parameters));
  if (effect.table) {
    const curve = (key: string) => points?.[key] ?? IDENTITY;
    data.set(effect.table.pack(parameters, curve), settingFloats(effect));
  }
  return data;
}

export type GeneratedKind = 'generated.gradient' | 'generated.solid-color';

export type SourcePass =
  | { kind: GeneratedKind; uniforms: Float32Array<ArrayBuffer> }
  | {
      kind: 'picture';
      sourceId: SourceId;
      fit: Fit;
      mirror: boolean;
      shader?: ShaderDraw;
    };

export interface LayerPass {
  layerId: LayerId;
  opacity: number;
  blend: BlendMode;
  source: SourcePass;
  effects: EffectPass[];
  masks?: MaskStack;
  hidden?: true;
}

function withMasks(
  masks: readonly Mask[],
  extent: RenderSnapshot['extent'],
): { masks?: MaskStack } {
  const stack = maskStack(masks, extent);
  return stack ? { masks: stack } : {};
}

export interface RenderPlan {
  extent: { width: number; height: number };
  layers: LayerPass[];
  feeds?: LayerId[];
  sceneEffects?: EffectPass[];
}

interface Chain {
  source: { id: string; definitionId: string; media: readonly string[] };
  effects: readonly Effect[];
}

function sourcePass(
  source: Source,
  fit: Fit,
  extent: RenderSnapshot['extent'],
): SourcePass {
  switch (source.definitionId) {
    case 'generated.gradient':
      return {
        kind: source.definitionId,
        uniforms: packGradientUniforms(source.parameters, extent),
      };
    case 'generated.solid-color':
      return {
        kind: source.definitionId,
        uniforms: packSolidColorUniforms(source.parameters),
      };
    case 'generated.shader': {
      const shader = shaderDraw(source.parameters);
      return {
        kind: 'picture',
        sourceId: source.id,
        fit: 'stretch',
        mirror: false,
        ...(shader && { shader }),
      };
    }
    default:
      return {
        kind: 'picture',
        sourceId: source.id,
        fit,
        mirror:
          source.definitionId === CAMERA_DEFINITION_ID &&
          source.parameters.mirror,
      };
  }
}

function effectPass(
  effect: Effect,
  chain: Chain,
  extent: RenderSnapshot['extent'],
  quality: RenderQuality,
): EffectPass {
  const file = effectFile(effect.definitionId);
  if (file?.kind === 'plain') return plainPass(effect, file, extent, quality);
  return keptPass(effect, file, chain, extent);
}

function plainPass(
  effect: Effect,
  file: PlainEffect,
  extent: RenderSnapshot['extent'],
  quality: RenderQuality,
): EffectPass {
  return {
    effectId: effect.id,
    kind: 'plain',
    definition: file.id,
    uniforms: packPlainUniforms(file, effect.parameters, effect.points),
    ...(file.file && effect.file !== undefined && { file: effect.file }),
    ...(file.second && effect.second && { second: effect.second }),
    ...withMasks(effect.masks, extent),
    ...softOf(file, effect.parameters, extent, quality),
  };
}

function keptPass(
  effect: Effect,
  file: EffectFile | undefined,
  chain: Chain,
  extent: RenderSnapshot['extent'],
): EffectPass {
  const kept = {
    effectId: effect.id,
    definition: effect.definitionId,
    signature: historySignature(chain, chain.effects.indexOf(effect), extent),
    parameters: effect.parameters,
    ...withMasks(effect.masks, extent),
  };
  if (file?.kind !== 'emitter') return { ...kept, kind: 'history' };
  const sprite = effect.parameters.shape === 'layer' && effect.second;
  return { ...kept, kind: 'emitter', ...(sprite && { second: sprite }) };
}

function readsNone(effect: Effect): boolean {
  const file = effectFile(effect.definitionId);
  return file?.kind === 'plain' && file.second === true && !effect.second;
}

function leftOut(effect: Effect, extent: RenderSnapshot['extent']): boolean {
  if (effect.bypassed) return true;
  if (readsNone(effect)) return true;
  const file = effectFile(effect.definitionId);
  if (file?.kind !== 'plain' || file.idle?.(effect.parameters) !== true) {
    return false;
  }
  return maskStack(effect.masks, extent) === undefined;
}

function chainPasses(
  chain: Chain,
  extent: RenderSnapshot['extent'],
  quality: RenderQuality,
): EffectPass[] {
  return chain.effects
    .filter((effect) => !leftOut(effect, extent))
    .map((effect) => effectPass(effect, chain, extent, quality));
}

const layerChain = (layer: RenderLayer): Chain => ({
  source: { ...layer.source, media: mediaOf(layer.source) },
  effects: layer.effects,
});

const sceneChain = (snapshot: RenderSnapshot): Chain => ({
  source: { id: snapshot.sceneId, definitionId: 'scene', media: [] },
  effects: snapshot.effects,
});

function readableMasks(snapshot: RenderSnapshot): RenderSnapshot {
  const { layers, effects } = snapshot;
  const all = [...effects, ...layers.flatMap((layer) => layer.effects)];
  const masks = [
    ...all.flatMap((e) => e.masks),
    ...layers.flatMap((l) => l.masks),
  ];
  if (!masks.some((mask) => mask.second)) return snapshot;
  const ids = new Set(layers.map((layer) => layer.id));
  const reads = readsOf(layers);
  const { cut } = feedOrder(reads, [...ids]);
  const fix =
    (holder: LayerId | undefined) =>
    (mask: Mask): Mask => {
      const { second } = mask;
      if (!second) return mask;
      if (ids.has(second) && !cut.has(`${String(holder)}>${second}`)) {
        return mask;
      }
      const none = { ...mask };
      delete none.second;
      return none;
    };
  const fixEffect = (holder: LayerId | undefined) => (effect: Effect) => ({
    ...effect,
    masks: effect.masks.map(fix(holder)),
  });
  return {
    ...snapshot,
    layers: layers.map((layer) => ({
      ...layer,
      effects: layer.effects.map(fixEffect(layer.id)),
      masks: layer.masks.map(fix(layer.id)),
    })),
    effects: effects.map(fixEffect(undefined)),
  };
}

export function compileRenderPlan(
  given: RenderSnapshot,
  quality: RenderQuality = RENDER_QUALITY_DEFAULT,
): RenderPlan {
  const snapshot = readableMasks(given);
  const { extent } = snapshot;
  const sceneEffects = chainPasses(sceneChain(snapshot), extent, quality);
  return withFeeds({
    extent,
    layers: snapshot.layers.map((layer) => ({
      layerId: layer.id,
      opacity: layer.opacity,
      blend: layer.blend,
      source: sourcePass(layer.source, layer.fit, extent),
      effects: chainPasses(layerChain(layer), extent, quality),
      ...withMasks(layer.masks, extent),
      ...(!layer.visible && { hidden: true as const }),
    })),
    ...(sceneEffects.length > 0 ? { sceneEffects } : {}),
  });
}

function withFeeds(plan: RenderPlan): RenderPlan {
  const { reads, read } = planReads(plan);
  if (read.length === 0 && !plan.layers.some((layer) => layer.hidden)) {
    return plan;
  }
  const ids = new Set(plan.layers.map((layer) => layer.layerId));
  const { order, cut } = feedOrder(
    reads,
    read.filter((id) => ids.has(id)),
  );
  const kept = keeper(ids, cut);
  const layers = plan.layers
    .map((layer) => ({
      ...layer,
      effects: layer.effects.filter(kept(layer.layerId)),
    }))
    .filter((layer) => !layer.hidden || order.includes(layer.layerId));
  const sceneEffects = plan.sceneEffects?.filter(kept(undefined)) ?? [];
  return {
    extent: plan.extent,
    layers,
    ...(sceneEffects.length > 0 && { sceneEffects }),
    ...(order.length > 0 && { feeds: order }),
  };
}

const keeper =
  (ids: ReadonlySet<LayerId>, cut: ReadonlySet<string>) =>
  (holder: LayerId | undefined) =>
  (effect: EffectPass) => {
    const second = secondOf(effect);
    return (
      second === undefined ||
      (ids.has(second) && !cut.has(`${String(holder)}>${second}`))
    );
  };

function planReads(plan: RenderPlan) {
  const reads = new Map(
    plan.layers.map((layer) => [
      layer.layerId,
      [
        ...layer.effects.flatMap(effectReads),
        ...maskReads(layer.masks),
        ...shaderLayerReads(layer.source),
      ],
    ]),
  );
  const read = [
    ...[...reads.values()].flat(),
    ...(plan.sceneEffects ?? []).flatMap(effectReads),
  ];
  return { reads, read };
}

const secondOf = (effect: EffectPass): LayerId | undefined =>
  effect.kind === 'history' ? undefined : effect.second;

const maskReads = (stack: MaskStack | undefined): LayerId[] =>
  stack?.draws.flatMap((draw) => draw.second ?? []) ?? [];

function effectReads(effect: EffectPass): LayerId[] {
  const second = secondOf(effect);
  return [...(second ? [second] : []), ...maskReads(effect.masks)];
}
