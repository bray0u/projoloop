import { dropLostClips } from './arrangements';
import { copiedMasks } from './mask-edits';
import { current, type Draft } from 'immer';
import {
  isLayerRead,
  SHADER_DEFINITION_ID,
  type ChannelPicks,
} from './definitions/shader';
import type { Reaction, ReactionId } from './definitions/audio';
import { dropLostBindings } from './delete-losses';
import { onLayerInStack, uniqueName, type Edit } from './edits';
import { gradientLayer } from './new-project';
import {
  isLink,
  playedSource,
  type Effect,
  type EffectId,
  type Layer,
  type LayerId,
  type Scene,
  type SceneId,
  type Source,
  type SourceId,
} from './project';
import { settleSeconds } from './second-pictures';
import type { LaunchTiming } from './show';
import type { FadeClock, Side, Transitions } from './transitions';
import { newTimeline, type PointId, type Points } from './timeline';

function nextSceneName(names: readonly string[]): string {
  let number = names.length + 1;
  while (names.includes(`Scene ${String(number)}`)) number++;
  return `Scene ${String(number)}`;
}

export function addScene(ids: {
  scene: SceneId;
  layer: LayerId;
  source: SourceId;
}): Edit {
  return {
    label: 'scene.add',
    change(project) {
      project.scenes.push({
        id: ids.scene,
        name: nextSceneName(project.scenes.map((scene) => scene.name)),
        layers: [gradientLayer(ids.layer, ids.source)],
        effects: [],
        reactions: [],
        timeline: newTimeline(),
      });
    },
  };
}

function onScene(
  label: Edit['label'],
  id: SceneId,
  change: (scene: Draft<Scene>) => void,
): Edit {
  return {
    label,
    change(project) {
      const scene = project.scenes.find((entry) => entry.id === id);
      if (scene) change(scene);
    },
  };
}

export function renameScene(id: SceneId, name: string): Edit {
  return onScene('scene.name', id, (scene) => {
    scene.name = name;
  });
}

type Changed = Parameters<Edit['change']>[0];

const showChoice =
  <Value>(
    label: Edit['label'],
    set: (project: Changed, value: Value) => void,
  ) =>
  (value: Value): Edit => ({
    label,
    change(project) {
      set(project, value);
    },
  });

export const setLaunchTiming = showChoice<LaunchTiming>(
  'run.timing',
  (project, timing) => {
    project.launchTiming = timing;
  },
);

export function setTransition<S extends Side>(
  side: S,
  change: Partial<Transitions[S]>,
): Edit {
  return {
    label: 'run.transition',
    change(project) {
      Object.assign(project.transitions[side], change);
    },
  };
}

export const setTransitionClock = showChoice<FadeClock>(
  'run.transitionClock',
  (project, clock) => {
    project.transitionClock = clock;
  },
);

function copySource(
  source: Source,
  copied: (old: string) => string,
  seconds: (old: LayerId) => LayerId,
): Source {
  const id = copied(source.id) as SourceId;
  if (isLink(source)) {
    return {
      ...source,
      id,
      parameters: {
        ...source.parameters,
        layer: copied(source.parameters.layer) as LayerId,
      },
    };
  }
  if (source.definitionId !== SHADER_DEFINITION_ID) return { ...source, id };
  const follow = (channels: ChannelPicks): ChannelPicks =>
    channels.map((pick) =>
      isLayerRead(pick.from) ? { ...pick, from: seconds(pick.from) } : pick,
    ) as ChannelPicks;
  const { parameters } = source;
  return {
    ...source,
    id,
    parameters: {
      ...parameters,
      channels: follow(parameters.channels),
      buffers: parameters.buffers.map((buffer) => ({
        ...buffer,
        channels: follow(buffer.channels),
      })),
    },
  };
}

export function idCopier(newId: () => string): (old: string) => string {
  const copies = new Map<string, string>();
  return (old) => {
    const known = copies.get(old) ?? newId();
    copies.set(old, known);
    return known;
  };
}

export function copyLayer(
  layer: Layer,
  copied: (old: string) => string,
  seconds: (old: LayerId) => LayerId = (old) => old,
): Layer {
  return {
    ...layer,
    id: copied(layer.id) as LayerId,
    source: copySource(layer.source, copied, seconds),
    effects: copyEffects(layer.effects, copied, seconds),
    masks: copiedMasks(layer.masks, copied, seconds),
    reactions: copyReactions(layer.reactions, copied),
  };
}

function copyEffects(
  effects: readonly Effect[],
  copied: (old: string) => string,
  seconds: (old: LayerId) => LayerId,
): Effect[] {
  return effects.map((effect) => ({
    ...effect,
    id: copied(effect.id) as EffectId,
    masks: copiedMasks(effect.masks, copied, seconds),
    ...(effect.second && { second: seconds(effect.second) }),
  }));
}

function copyReactions(
  reactions: readonly Reaction[],
  copied: (old: string) => string,
): Reaction[] {
  return reactions.map((reaction) => ({
    ...reaction,
    id: copied(reaction.id) as ReactionId,
    target: { ...reaction.target, owner: copied(reaction.target.owner) },
  }));
}

export function duplicateLayer(id: LayerId, newId: () => string): Edit {
  return onLayerInStack('layer.duplicate', id, (layer, stack, index) => {
    insertCopy(
      stack,
      index + 1,
      standaloneLayer(current(stack), current(layer)),
      idCopier(newId),
    );
  });
}

export function standaloneLayer(stack: readonly Layer[], layer: Layer): Layer {
  const played = playedSource(stack, layer) ?? layer.source;
  return { ...layer, source: { ...played, id: layer.source.id } };
}

function insertCopy(
  stack: Draft<Layer>[],
  to: number,
  layer: Layer,
  copied: (old: string) => string,
): void {
  const names = stack.map((entry) => entry.name);
  stack.splice(to, 0, {
    ...copyLayer(layer, copied),
    name: names.includes(layer.name)
      ? uniqueName(`${layer.name} copy`, names)
      : layer.name,
  });
}

export function copyLayerTo(
  id: LayerId,
  to: number,
  copied: (old: string) => string,
): Edit {
  return onLayerInStack('layer.copy', id, (layer, stack) => {
    insertCopy(
      stack,
      to,
      standaloneLayer(current(stack), current(layer)),
      copied,
    );
  });
}

export function pasteLayer(
  sceneId: SceneId,
  layer: Layer,
  to: number,
  copied: (old: string) => string,
): Edit {
  return {
    label: 'layer.paste',
    change(project) {
      const scene = project.scenes.find((entry) => entry.id === sceneId);
      if (!scene) return;
      insertCopy(scene.layers, to, layer, copied);
      settleSeconds(scene);
    },
  };
}

export function duplicateScene(id: SceneId, newId: () => string): Edit {
  return {
    label: 'scene.duplicate',
    change(project) {
      const index = project.scenes.findIndex((scene) => scene.id === id);
      const found = project.scenes[index];
      if (!found) return;
      const original = current(found);
      const copied = idCopier(newId);
      const toCopy = (old: LayerId) => copied(old) as LayerId;
      const sceneId = copied(original.id) as SceneId;
      project.scenes.splice(index + 1, 0, {
        ...original,
        id: sceneId,
        name: uniqueName(
          `${original.name} copy`,
          project.scenes.map((scene) => scene.name),
        ),
        layers: original.layers.map((layer) =>
          copyLayer(layer, copied, toCopy),
        ),
        effects: copyEffects(original.effects, copied, toCopy),
        reactions: copyReactions(original.reactions, copied),
        timeline: {
          cycleBeats: original.timeline.cycleBeats,
          lanes: original.timeline.lanes.map((lane) => ({
            target: { ...lane.target, owner: copied(lane.target.owner) },
            points: lane.points.map((point) => ({
              ...point,
              id: newId() as PointId,
            })) as Points,
          })),
        },
      });
    },
  };
}

export function deleteScene(id: SceneId): Edit {
  return {
    label: 'scene.delete',
    change(project) {
      if (project.scenes.length < 2) return;
      dropLostBindings(project, { kind: 'scene', id });
      dropLostClips(project, { kind: 'scene', ids: [id] });
      project.scenes = project.scenes.filter((scene) => scene.id !== id);
      for (const surface of project.projectionArrangement.mappingSurfaces) {
        if (surface.scene === id) surface.scene = null;
      }
    },
  };
}
