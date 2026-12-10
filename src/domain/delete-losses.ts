import { lostClips, type ArrangementId } from './arrangements';
import type { Draft } from 'immer';
import { maskSettingsOf } from '../masks/format/registry';
import { playbackActions, targetOwner } from './bindings';
import type { AudioInputId } from './definitions/audio';
import type { Binding, ControllerId } from './definitions/controls';
import { stopKey } from './colors';
import { effectOwners, layerOwners } from './owners';
import { lostSourceKeys } from './parameters';
import { lostShaderKeys } from './shader-mouse';
import { layerMasks } from './masks';
import { shaderReads } from './second-pictures';
import {
  linkedLayers,
  type EffectId,
  type Layer,
  type LayerId,
  type MaskId,
  type Project,
  type SceneId,
  type SourceId,
} from './project';
import type { StopId } from './values';
import type { MappingSurfaceId, OutputDestinationId } from './projection';
import type { ShowPresetId } from './show';

export type Doomed =
  | { kind: 'layer'; id: LayerId }
  | { kind: 'source'; layer: LayerId; to: string }
  | { kind: 'stop'; source: SourceId; stop: StopId }
  | {
      kind: 'variables';
      source: SourceId;
      names: readonly string[];
      mouse?: boolean;
    }
  | { kind: 'effect'; id: EffectId }
  | { kind: 'mask'; id: MaskId; to: string | null }
  | { kind: 'scene'; id: SceneId }
  | { kind: 'surface'; id: MappingSurfaceId }
  | { kind: 'output'; id: OutputDestinationId }
  | { kind: 'preset'; id: ShowPresetId }
  | { kind: 'arrangement'; id: ArrangementId }
  | { kind: 'controller'; id: ControllerId }
  | { kind: 'audio-input'; id: AudioInputId };

export interface Losses {
  bindings: Binding[];
  reactions: number;
  lanes: number;
  seconds: number;
  layerMasks: number;
  shaders: string[];
  clips: { clips: number; arrangements: number };
}

const NO_CLIPS = { clips: 0, arrangements: 0 };

function clipsOf(project: Project, doomed: Doomed): Losses['clips'] {
  if (doomed.kind === 'scene') {
    return lostClips(project, { kind: 'scene', ids: [doomed.id] });
  }
  if (doomed.kind === 'surface') {
    return lostClips(project, { kind: 'surface', ids: [doomed.id] });
  }
  if (doomed.kind !== 'output') return NO_CLIPS;
  const ids = project.projectionArrangement.mappingSurfaces
    .filter((surface) => surface.outputDestinationId === doomed.id)
    .map((surface) => surface.id);
  return lostClips(project, { kind: 'surface', ids });
}

export function usesOfInput(
  project: Pick<Project, 'scenes' | 'beatClock'>,
  id: AudioInputId,
): { reactions: number; beatClock: boolean } {
  const reactions = project.scenes
    .flatMap((scene) => [...scene.layers, scene])
    .flatMap((holder) => holder.reactions)
    .filter((reaction) => reaction.input === id).length;
  const { source, input } = project.beatClock;
  return { reactions, beatClock: source === 'audio' && input === id };
}

interface Reach {
  owners: ReadonlySet<string>;
  keys?: ReadonlySet<string>;
  also?: (binding: Binding) => boolean;
}

const NOTHING: Reach = { owners: new Set() };

const owned = (ids: readonly string[]): Reach => ({ owners: new Set(ids) });

const allLayers = (project: Project) =>
  project.scenes.flatMap((scene) => scene.layers);

export function deletedLayerOwners(
  stack: readonly Layer[],
  layer: Layer,
): string[] {
  const handedOver = linkedLayers(stack, layer.id).length > 0;
  return layerOwners(layer).filter(
    (owner) => !handedOver || owner !== layer.source.id,
  );
}

const holders = (project: Project) =>
  project.scenes.flatMap((scene) => [...scene.layers, scene]);

function maskReach(project: Project, id: MaskId, to: string | null) {
  const old = holders(project)
    .flatMap((holder) => layerMasks(holder))
    .find((placed) => placed.mask.id === id)?.mask;
  if (!old || old.definitionId === to) return NOTHING;
  if (to === null) return owned([old.id]);
  return {
    ...owned([old.id]),
    keys: new Set(
      maskSettingsOf(old.definitionId).map((setting) => setting.key),
    ),
  };
}

function sourceReach(project: Project, layerId: LayerId, to: string): Reach {
  const layer = allLayers(project).find((entry) => entry.id === layerId);
  if (!layer || layer.source.definitionId === to) return NOTHING;
  const { id } = layer.source;
  return {
    ...owned([id]),
    keys: lostSourceKeys(layer.source, to),
    also: ({ target }) =>
      (target.kind === 'color' && target.owner === id) ||
      (target.kind === 'playback' &&
        target.source === id &&
        !playbackActions({ definitionId: to }).includes(target.action)),
  };
}

function sceneReach(project: Project, id: SceneId): Reach {
  const scene = project.scenes.find((entry) => entry.id === id);
  if (!scene || project.scenes.length < 2) return NOTHING;
  return owned([
    ...scene.layers.flatMap(layerOwners),
    ...scene.effects.flatMap(effectOwners),
  ]);
}

type Bound = Exclude<Doomed, { kind: 'audio-input' }>;

const REACH: {
  [Kind in Bound['kind']]: (
    project: Project,
    doomed: Extract<Bound, { kind: Kind }>,
  ) => Reach;
} = {
  layer: (project, { id }) =>
    owned(
      project.scenes.flatMap(({ layers }) =>
        layers
          .filter((layer) => layer.id === id)
          .flatMap((layer) => deletedLayerOwners(layers, layer)),
      ),
    ),
  effect: (project, { id }) =>
    owned(
      holders(project)
        .flatMap((holder) => holder.effects)
        .filter((effect) => effect.id === id)
        .flatMap(effectOwners),
    ),
  source: (project, { layer, to }) => sourceReach(project, layer, to),
  stop: (_project, { source, stop }) => ({
    owners: new Set([source]),
    keys: new Set([stopKey(stop)]),
  }),
  variables: (_project, { source, names, mouse = false }) => ({
    owners: new Set([source]),
    keys: lostShaderKeys(names, mouse),
  }),
  mask: (project, { id, to }) => maskReach(project, id, to),
  scene: (project, { id }) => sceneReach(project, id),
  surface: () => NOTHING,
  preset: (_project, { id }) => owned([id]),
  arrangement: (_project, { id }) => owned([id]),
  output: () => NOTHING,
  controller: (_project, { id }) => ({
    ...NOTHING,
    also: (binding) => binding.controller === id,
  }),
};

function reach(project: Project, doomed: Bound): Reach {
  const of = REACH[doomed.kind] as (project: Project, doomed: Bound) => Reach;
  return of(project, doomed);
}

function reaches(found: Reach, owner: string, key?: string): boolean {
  if (!found.owners.has(owner)) return false;
  return !found.keys || (key !== undefined && found.keys.has(key));
}

function inputLosses(project: Project, id: AudioInputId): Losses {
  const uses = usesOfInput(project, id);
  return {
    bindings: [],
    reactions: uses.beatClock ? 0 : uses.reactions,
    lanes: 0,
    seconds: 0,
    layerMasks: 0,
    shaders: [],
    clips: NO_CLIPS,
  };
}

export function losses(project: Project, doomed: Doomed): Losses {
  if (doomed.kind === 'audio-input') return inputLosses(project, doomed.id);
  const found = reach(project, doomed);
  const settingOf = (target: { owner: string; key: string }) =>
    reaches(found, target.owner, target.key);
  return {
    bindings: project.bindings.filter(
      (binding) =>
        reaches(
          found,
          targetOwner(binding.target),
          'key' in binding.target ? binding.target.key : undefined,
        ) || found.also?.(binding) === true,
    ),
    reactions: holders(project)
      .flatMap((holder) => holder.reactions)
      .filter((reaction) => settingOf(reaction.target)).length,
    lanes: project.scenes
      .flatMap((scene) => scene.timeline.lanes)
      .filter((lane) => settingOf(lane.target)).length,
    seconds: readingIt(
      doomed,
      holders(project).flatMap((h) => h.effects),
    ),
    layerMasks: readingIt(
      doomed,
      holders(project).flatMap((holder) => [
        ...holder.effects.flatMap((effect) => effect.masks),
        ...('masks' in holder ? holder.masks : []),
      ]),
    ),
    shaders:
      doomed.kind === 'layer'
        ? allLayers(project)
            .filter((layer) => shaderReads(layer.source).includes(doomed.id))
            .map((layer) => layer.name)
        : [],
    clips: clipsOf(project, doomed),
  };
}

function readingIt(
  doomed: Doomed,
  readers: readonly { second?: LayerId | undefined }[],
): number {
  if (doomed.kind !== 'layer') return 0;
  return readers.filter((reader) => reader.second === doomed.id).length;
}

export function dropLostBindings(
  project: Draft<Project>,
  doomed: Doomed,
): void {
  const gone = new Set(
    losses(project as Project, doomed).bindings.map((binding) => binding.id),
  );
  if (gone.size === 0) return;
  project.bindings = project.bindings.filter(
    (binding) => !gone.has(binding.id),
  );
}
