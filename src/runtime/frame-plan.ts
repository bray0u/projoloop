import type { EffectId, LayerId } from '../domain/project';
import type { MaskStack } from './mask-plan';
import type {
  EffectPass,
  EmitterPass,
  LayerPass,
  RenderPlan,
} from './render-plan';
import type { RenderStatus } from './render-protocol';
import { shaderLayerReads } from './shader-plan';

export type LayerTexture = 'layerA' | 'layerB' | 'layerC';

export type MaskTexture = 'mask' | 'blurA' | 'blurB' | Combined;

type Combined = 'combinedA' | 'combinedB';

export type MaskRead = 'mask' | 'blurB' | Combined;

export interface MaskOf {
  owner: string;
  index: number;
}

export type SceneTexture = 'sceneA' | 'sceneB';

export type FeedTexture = `feed${number}`;

export interface HandedLayer {
  layer: LayerId;
  input: FeedTexture;
}

export type FrameStep =
  | { target: 'sceneA'; load: 'clear'; draw: undefined }
  | { target: 'layerA'; load: 'clear'; draw: 'source'; layerId: LayerId }
  | {
      target: LayerTexture;
      load: 'clear';
      draw: 'effect';
      input: LayerTexture;
      effectId: EffectId;
      second?: FeedTexture;
    }
  | {
      target: SceneTexture;
      load: 'clear';
      draw: 'composite';
      input: LayerTexture | FeedTexture;
      backdrop: SceneTexture;
      layerId: LayerId;
    }
  | { target: 'canvas'; load: 'clear'; draw: 'present'; input: SceneTexture }
  | {
      draw: 'hand';
      layerId: LayerId;
      reads: readonly HandedLayer[];
    }
  | {
      target: LayerTexture | SceneTexture | FeedTexture;
      load: 'clear';
      draw: 'copy';
      input: LayerTexture | SceneTexture;
    }
  | (MaskOf & {
      target: 'mask';
      load: 'clear';
      draw: 'mask';
      input: LayerTexture | FeedTexture;
    })
  | (MaskOf & {
      target: 'blurA' | 'blurB';
      load: 'clear';
      draw: 'blur';
      input: 'mask' | 'blurA';
    })
  | (MaskOf & {
      target: Combined;
      load: 'clear';
      draw: 'combine';
      mask: 'mask' | 'blurB';
      soFar: Combined;
    })
  | (MaskOf & {
      target: LayerTexture;
      load: 'clear';
      draw: 'mix';
      input: LayerTexture;
      result: LayerTexture;
      mask: MaskRead;
    })
  | {
      target: LayerTexture;
      load: 'clear';
      draw: 'emit';
      input: LayerTexture;
      effectId: EffectId;
      second?: FeedTexture;
      masks?: MaskOf & { read: MaskRead };
    }
  | (MaskOf & {
      target: LayerTexture;
      load: 'clear';
      draw: 'cut';
      input: LayerTexture;
      mask: MaskRead;
    });

const OTHER = {
  layerA: 'layerB',
  layerB: 'layerA',
  layerC: 'layerA',
  sceneA: 'sceneB',
  sceneB: 'sceneA',
} as const;

const LAYER_TEXTURES: readonly LayerTexture[] = ['layerA', 'layerB', 'layerC'];

function stackSteps(
  owner: string,
  stack: MaskStack,
  input: LayerTexture,
  feeds: Feeds,
): { steps: FrameStep[]; read: MaskRead; last: MaskOf } {
  const several = stack.draws.length > 1;
  const steps: FrameStep[] = [];
  let read: MaskRead = 'mask';
  let last: MaskOf = { owner, index: 0 };
  stack.draws.forEach(({ index, blur, second }, place) => {
    const of: MaskOf = { owner, index };
    last = of;
    const from = feeds.get(second) ?? input;
    steps.push({
      ...of,
      target: 'mask',
      load: 'clear',
      draw: 'mask',
      input: from,
    });
    if (blur) {
      steps.push(
        { ...of, target: 'blurA', load: 'clear', draw: 'blur', input: 'mask' },
        { ...of, target: 'blurB', load: 'clear', draw: 'blur', input: 'blurA' },
      );
    }
    const drawn = blur ? 'blurB' : 'mask';
    if (!several) {
      read = drawn;
      return;
    }
    const target: Combined = place % 2 === 0 ? 'combinedA' : 'combinedB';
    const soFar: Combined = target === 'combinedA' ? 'combinedB' : 'combinedA';
    steps.push({
      ...of,
      target,
      load: 'clear',
      draw: 'combine',
      mask: drawn,
      soFar,
    });
    read = target;
  });
  return { steps, read, last };
}

function maskSteps(
  { effectId, masks }: EffectPass,
  input: LayerTexture,
  result: LayerTexture,
  feeds: Feeds,
): { steps: FrameStep[]; output: LayerTexture } {
  if (!masks) return { steps: [], output: result };
  const output =
    LAYER_TEXTURES.find((name) => name !== input && name !== result) ??
    'layerC';
  const { steps, read, last } = stackSteps(effectId, masks, input, feeds);
  return {
    steps: [
      ...steps,
      {
        ...last,
        target: output,
        load: 'clear',
        draw: 'mix',
        input,
        result,
        mask: read,
      },
    ],
    output,
  };
}

function emitSteps(
  { effectId, masks, second }: EmitterPass,
  input: LayerTexture,
  target: LayerTexture,
  feeds: Feeds,
): FrameStep[] {
  const sprite = feeds.get(second);
  const emit = {
    target,
    load: 'clear',
    draw: 'emit',
    input,
    effectId,
    ...(sprite && { second: sprite }),
  } as const;
  if (!masks) return [emit];
  const { steps, read, last } = stackSteps(effectId, masks, input, feeds);
  return [...steps, { ...emit, masks: { ...last, read } }];
}

function cutSteps(
  { layerId, masks }: LayerPass,
  input: LayerTexture,
  feeds: Feeds,
): { steps: FrameStep[]; output: LayerTexture } {
  if (!masks) return { steps: [], output: input };
  const output = OTHER[input];
  const { steps, read, last } = stackSteps(layerId, masks, input, feeds);
  return {
    steps: [
      ...steps,
      {
        ...last,
        target: output,
        load: 'clear',
        draw: 'cut',
        input,
        mask: read,
      },
    ],
    output,
  };
}

function chainSteps(
  effects: readonly EffectPass[],
  from: LayerTexture,
  feeds: Feeds,
): { steps: FrameStep[]; output: LayerTexture } {
  const steps: FrameStep[] = [];
  let input = from;
  for (const effect of effects) {
    const { effectId } = effect;
    const target: LayerTexture = OTHER[input];
    if (effect.kind === 'emitter') {
      steps.push(...emitSteps(effect, input, target, feeds));
      input = target;
      continue;
    }
    const second =
      effect.kind === 'plain' ? feeds.get(effect.second) : undefined;
    steps.push({
      target,
      load: 'clear',
      draw: 'effect',
      input,
      effectId,
      ...(second && { second }),
    });
    const masked = maskSteps(effect, input, target, feeds);
    steps.push(...masked.steps);
    input = masked.output;
  }
  return { steps, output: input };
}

function sceneChainSteps(
  effects: readonly EffectPass[],
  scene: SceneTexture,
  feeds: Feeds,
): FrameStep[] {
  const chain = chainSteps(effects, 'layerA', feeds);
  return [
    { target: 'layerA', load: 'clear', draw: 'copy', input: scene },
    ...chain.steps,
    { target: scene, load: 'clear', draw: 'copy', input: chain.output },
  ];
}

type Feeds = ReadonlyMap<LayerId | undefined, FeedTexture>;

function pictureSteps(
  pass: LayerPass,
  feeds: Feeds,
): { steps: FrameStep[]; output: LayerTexture } {
  const { layerId } = pass;
  const reads = shaderLayerReads(pass.source).flatMap((layer) => {
    const input = feeds.get(layer);
    return input ? [{ layer, input }] : [];
  });
  const steps: FrameStep[] = [
    ...(reads.length > 0
      ? [
          {
            draw: 'hand',
            layerId,
            reads,
          } as const,
        ]
      : []),
    { target: 'layerA', load: 'clear', draw: 'source', layerId },
  ];
  const chain = chainSteps(pass.effects, 'layerA', feeds);
  steps.push(...chain.steps);
  const cut = cutSteps(pass, chain.output, feeds);
  steps.push(...cut.steps);
  return { steps, output: cut.output };
}

function layerSteps(
  pass: LayerPass,
  backdrop: SceneTexture,
  feeds: Feeds,
): FrameStep[] {
  const { layerId } = pass;
  const fed = feeds.get(layerId);
  const picture = fed ? { steps: [], output: fed } : pictureSteps(pass, feeds);
  return [
    ...picture.steps,
    {
      target: OTHER[backdrop],
      load: 'clear',
      draw: 'composite',
      input: picture.output,
      backdrop,
      layerId,
    },
  ];
}

function feedSteps(plan: RenderPlan, feeds: Feeds): FrameStep[] {
  return (plan.feeds ?? []).flatMap((id) => {
    const pass = plan.layers.find((layer) => layer.layerId === id);
    const target = feeds.get(id);
    if (!pass || !target) return [];
    const picture = pictureSteps(pass, feeds);
    return [
      ...picture.steps,
      { target, load: 'clear', draw: 'copy', input: picture.output } as const,
    ];
  });
}

export function frameSteps(plan: RenderPlan, coveredBy?: LayerId): FrameStep[] {
  const feeds: Feeds = new Map(
    (plan.feeds ?? []).map((id, index) => [
      id,
      `feed${String(index)}` as FeedTexture,
    ]),
  );
  const steps: FrameStep[] = [
    { target: 'sceneA', load: 'clear', draw: undefined },
    ...feedSteps(plan, feeds),
  ];
  const shown = Math.max(
    0,
    plan.layers.findIndex((layer) => layer.layerId === coveredBy),
  );
  let scene: SceneTexture = 'sceneA';
  for (const layer of plan.layers.slice(shown)) {
    if (layer.hidden) continue;
    steps.push(...layerSteps(layer, scene, feeds));
    scene = OTHER[scene];
  }
  if (plan.sceneEffects?.length)
    steps.push(...sceneChainSteps(plan.sceneEffects, scene, feeds));
  steps.push({
    target: 'canvas',
    load: 'clear',
    draw: 'present',
    input: scene,
  });
  return steps;
}

type OwnedStep = Extract<
  FrameStep,
  { draw: 'source' | 'effect' | 'composite' }
>;

export function groupKey(draw: OwnedStep['draw'], owner: string): string {
  return `${draw}/${owner}`;
}

export function plannedEffects(plan: RenderPlan): EffectPass[] {
  return [
    ...plan.layers.flatMap((layer) => layer.effects),
    ...(plan.sceneEffects ?? []),
  ];
}

export function masked(plan: RenderPlan): boolean {
  return (
    plan.layers.some((layer) => layer.masks !== undefined) ||
    plannedEffects(plan).some((effect) => effect.masks !== undefined)
  );
}

export function softens(plan: RenderPlan): boolean {
  return plannedEffects(plan).some(
    (effect) => effect.kind === 'plain' && effect.soft,
  );
}

export const maskKey = ({ owner, index }: MaskOf) =>
  `${owner}#${String(index)}`;

function maskStacks(plan: RenderPlan) {
  return [
    ...plannedEffects(plan).flatMap((effect) =>
      effect.masks ? [{ owner: effect.effectId, stack: effect.masks }] : [],
    ),
    ...plan.layers.flatMap((layer) =>
      layer.masks ? [{ owner: layer.layerId, stack: layer.masks }] : [],
    ),
  ];
}

export function plannedMasks(plan: RenderPlan): {
  masks: string[];
  owners: string[];
} {
  const stacks = maskStacks(plan);
  return {
    masks: stacks.flatMap(({ owner, stack }) =>
      stack.draws.map(({ index }) => maskKey({ owner, index })),
    ),
    owners: stacks.map(({ owner }) => owner),
  };
}

export interface Carried {
  to: string;
  from: string;
}

export function memoryPairs(
  plan: RenderPlan,
  rename: (id: string) => string,
): {
  histories: (Carried & { signature: string })[];
  emitters: (Carried & { signature: string })[];
  masks: Carried[];
} {
  const effects = plannedEffects(plan);
  const kept = (kind: 'history' | 'emitter') =>
    effects.flatMap((effect) =>
      effect.kind === kind
        ? [
            {
              to: effect.effectId,
              from: rename(effect.effectId),
              signature: effect.signature,
            },
          ]
        : [],
    );
  return {
    histories: kept('history'),
    emitters: kept('emitter'),
    masks: maskStacks(plan).flatMap(({ owner, stack }) =>
      stack.draws.map(({ index }) => ({
        to: maskKey({ owner, index }),
        from: maskKey({ owner: rename(owner), index }),
      })),
    ),
  };
}

export function ownGroupKey(step: OwnedStep): string {
  return groupKey(
    step.draw,
    step.draw === 'effect' ? step.effectId : step.layerId,
  );
}

export function plannedIds(plan: RenderPlan): {
  layers: LayerId[];
  effects: EffectId[];
} {
  return {
    layers: plan.layers.map((pass) => pass.layerId),
    effects: plannedEffects(plan).map((effect) => effect.effectId),
  };
}

export function staleIds<Id>(known: Iterable<Id>, planned: Id[]): Id[] {
  const kept = new Set(planned);
  return [...known].filter((id) => !kept.has(id));
}

interface Extent {
  width: number;
  height: number;
}

export function fitting<Sized extends { extent: Extent }>(
  current: Sized | undefined,
  extent: Extent,
): Sized | undefined {
  const fits =
    current?.extent.width === extent.width &&
    current.extent.height === extent.height;
  return fits ? current : undefined;
}

export function sameNumbers(
  numbers: Float32Array,
  written: Float32Array | undefined,
): boolean {
  return (
    written !== undefined && numbers.every((value, i) => value === written[i])
  );
}

export function statusOf(error: { message: string } | null): RenderStatus {
  return error
    ? { state: 'failed', detail: error.message }
    : { state: 'ready' };
}

export function onceEach(
  report: (status: RenderStatus) => void,
): (status: RenderStatus) => void {
  let last = '';
  return (status) => {
    const state = JSON.stringify(status);
    if (state === last) return;
    last = state;
    report(status);
  };
}

export function sceneFrame(
  plan: RenderPlan,
  coveredBy?: LayerId,
): {
  steps: FrameStep[];
  result: SceneTexture;
  coveredBy: LayerId | undefined;
} {
  const steps = frameSteps(plan, coveredBy);
  const present = steps.at(-1);
  return {
    steps: steps.slice(0, -1),
    result: present?.draw === 'present' ? present.input : 'sceneA',
    coveredBy,
  };
}
