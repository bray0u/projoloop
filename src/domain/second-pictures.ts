import type { Draft } from 'immer';
import {
  isLayerRead,
  NO_CHANNEL,
  SHADER_DEFINITION_ID,
  type ChannelPick,
} from './definitions/shader';
import type { LayerId } from './project';

interface Read {
  second?: LayerId | undefined;
}

interface ReadingEffect extends Read {
  masks?: readonly Read[];
}

interface ShaderSource {
  definitionId: typeof SHADER_DEFINITION_ID;
  parameters: {
    channels: readonly ChannelPick[];
    buffers: readonly { channels: readonly ChannelPick[] }[];
  };
}

interface Reader {
  effects: readonly ReadingEffect[];
  masks?: readonly Read[];
  source?: ShaderSource | { definitionId: string };
}

const isShader = (source: Reader['source']): source is ShaderSource =>
  source?.definitionId === SHADER_DEFINITION_ID;

function shaderPicks(source: Reader['source']): ChannelPick[] {
  if (!isShader(source)) return [];
  const { channels, buffers } = source.parameters;
  return [...channels, ...buffers.flatMap((buffer) => buffer.channels)];
}

export function shaderReads(source: Reader['source']): LayerId[] {
  return shaderPicks(source).flatMap(({ from }) =>
    isLayerRead(from) ? [from] : [],
  );
}

interface SceneReads {
  layers: readonly (Reader & { id: LayerId; name: string })[];
  effects: readonly ReadingEffect[];
}

function readersOf<R extends Read>(holder: {
  effects: readonly (R & { masks?: readonly R[] })[];
  masks?: readonly R[];
}): R[] {
  return [
    ...holder.effects.flatMap((effect) => [effect, ...(effect.masks ?? [])]),
    ...(holder.masks ?? []),
  ];
}

export function readsOf(
  layers: readonly (Reader & { id: LayerId })[],
): Map<LayerId, LayerId[]> {
  return new Map(
    layers.map((layer) => [
      layer.id,
      [
        ...readersOf(layer).flatMap(({ second }) => (second ? [second] : [])),
        ...shaderReads(layer.source),
      ],
    ]),
  );
}

export function pathBetween(
  reads: ReadonlyMap<LayerId, readonly LayerId[]>,
  from: LayerId,
  to: LayerId,
): LayerId[] | undefined {
  const seen = new Set<LayerId>();
  const walk = (at: LayerId): LayerId[] | undefined => {
    if (at === to) return [at];
    if (seen.has(at)) return undefined;
    seen.add(at);
    for (const next of reads.get(at) ?? []) {
      const rest = walk(next);
      if (rest) return [at, ...rest];
    }
    return undefined;
  };
  return walk(from);
}

export function loopOf(
  layers: readonly (Reader & { id: LayerId })[],
  holder: LayerId | undefined,
  candidate: LayerId,
): LayerId[] | undefined {
  if (holder === undefined) return undefined;
  const path = pathBetween(readsOf(layers), candidate, holder);
  return path && [holder, ...path];
}

export function secondProblems(scene: SceneReads & { name: string }): string[] {
  const ids = new Set(scene.layers.map((layer) => layer.id));
  const named = (id: LayerId) =>
    scene.layers.find((layer) => layer.id === id)?.name ?? id;
  const missing = [...scene.layers, scene].flatMap((holder) =>
    readersOf(holder).flatMap(({ second }) =>
      second && !ids.has(second)
        ? [`${scene.name}: an effect reads a layer its scene does not have.`]
        : [],
    ),
  );
  const unknown = scene.layers.flatMap((layer) =>
    shaderReads(layer.source).some((read) => !ids.has(read))
      ? [
          `${scene.name}: a Custom shader reads a layer its scene does not have.`,
        ]
      : [],
  );
  const reads = readsOf(scene.layers);
  const loops = scene.layers.flatMap((layer) =>
    (reads.get(layer.id) ?? []).flatMap((second) => {
      const path = pathBetween(reads, second, layer.id);
      return path
        ? [
            `${scene.name}: ${[layer.id, ...path].map(named).join(' → ')} is a loop.`,
          ]
        : [];
    }),
  );
  return [...missing, ...unknown, ...loops];
}

export function settleSeconds(scene: Draft<SceneReads>): void {
  const ids = new Set(scene.layers.map((layer) => layer.id));
  const all = [scene, ...scene.layers].flatMap((holder) => readersOf(holder));
  for (const reader of all) {
    if (reader.second && !ids.has(reader.second)) delete reader.second;
  }
  for (const layer of scene.layers) {
    clearPicks(layer, (read) => !ids.has(read));
  }
  for (const layer of scene.layers) {
    for (const reader of readersOf(layer)) {
      const read = reader.second;
      if (read && loops(scene.layers, layer, read)) delete reader.second;
    }
    clearPicks(layer, (read) => loops(scene.layers, layer, read));
  }
}

function clearPicks(
  layer: Draft<Reader>,
  drops: (read: LayerId) => boolean,
): void {
  for (const pick of shaderPicks(layer.source) as Draft<ChannelPick>[]) {
    if (isLayerRead(pick.from) && drops(pick.from)) {
      Object.assign(pick, NO_CHANNEL);
    }
  }
}

function loops(
  layers: readonly (Reader & { id: LayerId })[],
  layer: Reader & { id: LayerId },
  read: LayerId,
): boolean {
  return loopOf(layers, layer.id, read) !== undefined;
}

export function feedOrder(
  reads: ReadonlyMap<LayerId, readonly LayerId[]>,
  wanted: readonly LayerId[],
): { order: LayerId[]; cut: Set<string> } {
  const order: LayerId[] = [];
  const cut = new Set<string>();
  const state = new Map<LayerId, 'open' | 'done'>();
  const visit = (id: LayerId) => {
    state.set(id, 'open');
    for (const next of reads.get(id) ?? []) {
      const seen = state.get(next);
      if (seen === 'open') cut.add(`${id}>${next}`);
      else if (seen === undefined && reads.has(next)) visit(next);
    }
    state.set(id, 'done');
    order.push(id);
  };
  for (const id of wanted) if (!state.has(id) && reads.has(id)) visit(id);
  return { order, cut };
}
