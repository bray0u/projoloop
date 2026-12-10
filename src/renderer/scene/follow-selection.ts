import type { EditLabel } from '../../domain/edits';
import type {
  EffectId,
  Layer,
  LayerId,
  Project,
  SceneId,
} from '../../domain/project';
import type { ProjectState } from '../../domain/project-store';
import type { Selection, Shown } from '../app/session-store';

export type Follow =
  | { selection: Shown; focus: 'row' | 'add' | undefined }
  | { selection: undefined; focus: 'add-layer' }
  | { selection: undefined; focus: 'add'; sceneId: SceneId };

type Holder = { kind: 'layer'; id: LayerId } | { kind: 'scene'; id: SceneId };

const sameHolder = (a: Holder, b: Holder) => a.kind === b.kind && a.id === b.id;

function effectSelection(id: EffectId, holder: Holder): Selection {
  return holder.kind === 'layer'
    ? { kind: 'effect', id, layerId: holder.id }
    : { kind: 'scene-effect', id, sceneId: holder.id };
}

function selectedEffect(
  selection: Selection | undefined,
): { id: EffectId; holder: Holder } | undefined {
  switch (selection?.kind) {
    case undefined:
    case 'layer':
      return undefined;
    case 'effect':
      return {
        id: selection.id,
        holder: { kind: 'layer', id: selection.layerId },
      };
    case 'scene-effect':
      return {
        id: selection.id,
        holder: { kind: 'scene', id: selection.sceneId },
      };
  }
}

function chainOf(project: Project, holder: Holder): EffectId[] | undefined {
  for (const scene of project.scenes) {
    const found =
      holder.kind === 'scene'
        ? scene.id === holder.id
          ? scene
          : undefined
        : scene.layers.find((entry) => entry.id === holder.id);
    if (found) return found.effects.map((effect) => effect.id);
  }
  return undefined;
}

function effectsOf(project: Project): Map<EffectId, Holder> {
  const found = new Map<EffectId, Holder>();
  for (const scene of project.scenes) {
    for (const layer of scene.layers) {
      for (const effect of layer.effects) {
        found.set(effect.id, { kind: 'layer', id: layer.id });
      }
    }
    for (const effect of scene.effects) {
      found.set(effect.id, { kind: 'scene', id: scene.id });
    }
  }
  return found;
}

function stacksOf(project: Project): Map<LayerId, readonly Layer[]> {
  const found = new Map<LayerId, readonly Layer[]>();
  for (const scene of project.scenes) {
    for (const layer of scene.layers) found.set(layer.id, scene.layers);
  }
  return found;
}

function owningLayer(selection: Selection): LayerId | undefined {
  if (selection.kind === 'layer') return selection.id;
  const { holder } = selectedEffect(selection) ?? {};
  return holder?.kind === 'layer' ? holder.id : undefined;
}

function layerAppeared(
  previous: ProjectState,
  next: ProjectState,
): Follow | undefined {
  const before = stacksOf(previous.project);
  const added = next.project.scenes
    .flatMap((scene) => scene.layers)
    .filter((layer) => !before.has(layer.id));
  const [layer] = added;
  if (added.length !== 1 || !layer) return undefined;
  return {
    selection: { kind: 'layer', id: layer.id, tab: 'layer' },
    focus: 'row',
  };
}

function afterLayerRemoval(
  previous: Project,
  next: Project,
  layerId: LayerId,
): Follow | undefined {
  const stack = stacksOf(previous).get(layerId);
  if (!stack || stacksOf(next).has(layerId)) return undefined;
  const sceneId = previous.scenes.find((scene) => scene.layers === stack)?.id;
  const remaining =
    next.scenes.find((scene) => scene.id === sceneId)?.layers ?? [];
  const index = stack.findIndex((layer) => layer.id === layerId);
  const nearest = remaining[index] ?? remaining[index - 1];
  return nearest
    ? { selection: { kind: 'layer', id: nearest.id }, focus: 'row' }
    : { selection: undefined, focus: 'add-layer' };
}

function undoneLabel(
  previous: ProjectState,
  next: ProjectState,
): EditLabel | undefined {
  const entry = previous.undoStack.at(-1);
  return entry && next.redoStack.at(-1) === entry ? entry.label : undefined;
}

function appeared(previous: Project, next: Project): Follow | undefined {
  const before = effectsOf(previous);
  const added = [...effectsOf(next)].filter(([id]) => !before.has(id));
  if (added.length !== 1) return undefined;
  const [[id, holder]] = added as [[EffectId, Holder]];
  return {
    selection: { ...effectSelection(id, holder), tab: 'effect' },
    focus: undefined,
  };
}

function afterRemoval(
  previous: ProjectState,
  next: ProjectState,
  id: EffectId,
  holder: Holder,
): Follow | undefined {
  const before = chainOf(previous.project, holder);
  const chain = chainOf(next.project, holder);
  if (!before?.includes(id) || !chain) return undefined;
  const layer: Follow =
    holder.kind === 'layer'
      ? { selection: { kind: 'layer', id: holder.id }, focus: 'add' }
      : { selection: undefined, focus: 'add', sceneId: holder.id };
  const undone = undoneLabel(previous, next);
  if (undone === 'effect.add') return layer;
  const index = before.indexOf(id);
  const order =
    undone === 'effect.duplicate'
      ? [chain[index - 1], chain[index]]
      : [chain[index], chain[index - 1]];
  const target = order.find((entry) => entry !== undefined);
  return target === undefined
    ? layer
    : { selection: effectSelection(target, holder), focus: 'row' };
}

export function followChange(
  previous: ProjectState,
  next: ProjectState,
  selection: Selection | undefined,
): Follow | undefined {
  if (previous.project === next.project) return undefined;
  const layer = layerAppeared(previous, next);
  if (layer) return layer;
  const added = appeared(previous.project, next.project);
  if (added) return added;
  const owner = selection && owningLayer(selection);
  const removed =
    owner && afterLayerRemoval(previous.project, next.project, owner);
  return (
    removed ??
    afterEffectGone(previous, next, selection) ??
    afterEffectCrossed(next.project, selection)
  );
}

function afterEffectCrossed(
  next: Project,
  selection: Selection | undefined,
): Follow | undefined {
  const selected = selectedEffect(selection);
  if (!selected) return undefined;
  const now = effectsOf(next).get(selected.id);
  if (now === undefined || sameHolder(now, selected.holder)) return undefined;
  return { selection: effectSelection(selected.id, now), focus: 'row' };
}

function afterEffectGone(
  previous: ProjectState,
  next: ProjectState,
  selection: Selection | undefined,
): Follow | undefined {
  const selected = selectedEffect(selection);
  if (!selected || effectsOf(next.project).has(selected.id)) return undefined;
  return afterRemoval(previous, next, selected.id, selected.holder);
}
