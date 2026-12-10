import { layerStanding, moveLayerTo, type Edit } from '../../domain/edits';
import {
  copyEffectTo,
  effectStanding,
  placeEffect,
  type EffectLanding,
  type EffectPlace,
} from '../../domain/effect-edits';
import type { LayerPlace } from '../../domain/edits';
import { copyLayerTo, idCopier } from '../../domain/scene-edits';
import {
  isScene,
  type EffectHolderId,
  type Effect,
  type EffectId,
  type Layer,
  type LayerId,
  type Scene,
} from '../../domain/project';
import { text } from '../../domain/strings';
import type { Selection } from '../app/session-store';

export type DragRow =
  | { kind: 'layer'; id: LayerId }
  | { kind: 'effect'; id: EffectId; holder: EffectHolderId };

export type DropPlace =
  DragRow | { kind: 'end'; id: string; holder: EffectHolderId };

export type PanelDrop =
  | { kind: 'layer'; id: LayerId; to: number; copy: boolean }
  | {
      kind: 'effect';
      id: EffectId;
      landing: EffectLanding;
      into: Layer | Scene;
      copy: boolean;
    };

export function movedTo(
  ids: readonly string[],
  dragged: string,
  over: string,
  after: boolean,
): number | undefined {
  const rest = ids.filter((id) => id !== dragged);
  const beside = rest.indexOf(over);
  if (beside < 0 || rest.length === ids.length) return undefined;
  const to = after ? beside + 1 : beside;
  return to === ids.indexOf(dragged) ? undefined : to;
}

function effectLanding(
  holders: readonly (Layer | Scene)[],
  dragged: DragRow & { kind: 'effect' },
  over: Exclude<DropPlace, { kind: 'layer' }>,
  below: boolean,
  copy: boolean,
): { landing: EffectLanding; into: Layer | Scene } | null {
  const into = holders.find((entry) => entry.id === over.holder);
  if (!into) return null;
  const ids: string[] = into.effects.map((entry) => entry.id);
  const from = copy ? -1 : ids.indexOf(dragged.id);
  const rest = ids.filter((id) => copy || id !== dragged.id);
  const beside = rest.indexOf(over.id);
  if (over.kind === 'effect' && beside < 0) return null;
  const to = {
    end: rest.length,
    effect: below ? beside + 1 : beside,
  }[over.kind];
  return to === from ? null : { landing: { holder: into.id, to }, into };
}

export function panelDrop(
  scene: Scene,
  dragged: DragRow,
  over: DropPlace,
  below: boolean,
  copy: boolean,
): PanelDrop | null | undefined {
  if (dragged.kind === 'layer') {
    if (over.kind !== 'layer') return undefined;
    const ids = scene.layers.map((entry) => entry.id);
    const { id } = dragged;
    if (copy) {
      const beside = ids.indexOf(over.id);
      if (beside < 0) return null;
      return { kind: 'layer', id, to: below ? beside : beside + 1, copy };
    }
    const to = movedTo(ids, id, over.id, !below);
    return to === undefined ? null : { kind: 'layer', id, to, copy };
  }
  if (over.kind === 'layer') return undefined;
  const found = effectLanding(
    [...scene.layers, scene],
    dragged,
    over,
    below,
    copy,
  );
  return found && { kind: 'effect', id: dragged.id, ...found, copy };
}

export function dropEdit(
  drop: PanelDrop,
  newId: () => string,
): { edit: Edit; select: Selection } {
  if (drop.kind === 'layer') {
    if (!drop.copy) {
      return {
        edit: moveLayerTo(drop.id, drop.to),
        select: { kind: 'layer', id: drop.id },
      };
    }
    const ids = idCopier(newId);
    return {
      edit: copyLayerTo(drop.id, drop.to, ids),
      select: { kind: 'layer', id: ids(drop.id) as LayerId },
    };
  }
  const { landing } = drop;
  const id = drop.copy ? (newId() as EffectId) : drop.id;
  return {
    edit: drop.copy
      ? copyEffectTo(drop.id, id, newId, landing)
      : placeEffect(drop.id, landing),
    select: selectionIn(drop.into, id),
  };
}

export function selectionIn(holder: Layer | Scene, id: EffectId): Selection {
  return isScene(holder)
    ? { kind: 'scene-effect', id, sceneId: holder.id }
    : { kind: 'effect', id, layerId: holder.id };
}

export function crossing(
  layers: readonly Layer[],
  layer: Layer,
  effect: Effect,
  place: EffectPlace,
): { landing: EffectLanding; into: Layer } | undefined {
  const standing = effectStanding(layer.effects, effect);
  const index = layers.findIndex((entry) => entry.id === layer.id);
  if (place === 'earlier' && standing.first) {
    const above = layers[index + 1];
    return (
      above && {
        landing: { holder: above.id, to: above.effects.length },
        into: above,
      }
    );
  }
  if (place === 'later' && standing.last) {
    const under = layers[index - 1];
    return under && { landing: { holder: under.id, to: 0 }, into: under };
  }
  return undefined;
}

export function sceneCrossing(
  scene: Pick<Scene, 'id' | 'layers' | 'effects'>,
  holder: Layer | Scene,
  effect: Effect,
  place: EffectPlace,
): { landing: EffectLanding; select: Selection } | undefined {
  const standing = effectStanding(holder.effects, effect);
  const top = scene.layers.at(-1);
  const { id } = effect;
  if (isScene(holder)) {
    return place === 'later' && standing.last && top
      ? {
          landing: { holder: top.id, to: 0 },
          select: { kind: 'effect', id, layerId: top.id },
        }
      : undefined;
  }
  return place === 'earlier' && standing.first && holder.id === top?.id
    ? {
        landing: { holder: scene.id, to: scene.effects.length },
        select: { kind: 'scene-effect', id, sceneId: scene.id },
      }
    : undefined;
}

export function layerStop(
  stack: readonly Layer[],
  layer: Layer,
  place: LayerPlace,
): string | undefined {
  const standing = layerStanding(stack, layer);
  const up = place === 'up' || place === 'top';
  if (up) return standing.top ? text('layer.already.top') : undefined;
  return standing.bottom ? text('layer.already.bottom') : undefined;
}

export function effectStop(
  chain: readonly Effect[],
  effect: Effect,
  place: EffectPlace,
): string | undefined {
  const standing = effectStanding(chain, effect);
  const earlier = place === 'earlier' || place === 'first';
  if (earlier) return standing.first ? text('effect.already.first') : undefined;
  return standing.last ? text('effect.already.last') : undefined;
}
