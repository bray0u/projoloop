import { targetOwner, targetSpec } from '../../domain/bindings';
import {
  isAction,
  type BindingTarget,
  type ControllerRef,
} from '../../domain/definitions/controls';
import type { Project, Scene } from '../../domain/project';
import type {
  ConnectedDevice,
  ControlsState,
} from '../controls/controls-runtime';
import type { Shown } from '../app/session-store';

export function selectionOf(
  project: Project,
  target: BindingTarget,
): Shown | undefined {
  const spec = targetSpec(project, target);
  if (!spec) return undefined;
  const owner = targetOwner(target);
  const scene = project.scenes.find((entry) => entry.id === spec.layerId);
  if (scene) return sceneEffectSelection(scene, owner);
  const layer = project.scenes
    .flatMap((entry) => entry.layers)
    .find((entry) => entry.id === spec.layerId);
  if (!layer) return undefined;
  if (owner === layer.id) return { kind: 'layer', id: layer.id, tab: 'layer' };
  if (owner === layer.source.id) {
    return { kind: 'layer', id: layer.id, tab: 'source' };
  }
  if (layer.masks.some((mask) => mask.id === owner)) {
    return { kind: 'layer', id: layer.id, tab: 'mask' };
  }
  const effect = layer.effects.find(
    (entry) =>
      entry.id === owner || entry.masks.some((mask) => mask.id === owner),
  );
  return (
    effect && {
      kind: 'effect',
      id: effect.id,
      layerId: layer.id,
      tab: effect.id === owner ? 'effect' : 'mask',
    }
  );
}

function sceneEffectSelection(scene: Scene, owner: string): Shown | undefined {
  const effect = scene.effects.find(
    (entry) =>
      entry.id === owner || entry.masks.some((mask) => mask.id === owner),
  );
  return (
    effect && {
      kind: 'scene-effect',
      id: effect.id,
      sceneId: scene.id,
      tab: effect.id === owner ? 'effect' : 'mask',
    }
  );
}

export function reachable(project: Project, target: BindingTarget): boolean {
  return isAction(target) || selectionOf(project, target) !== undefined;
}

export function controllerForDevice(
  project: Project,
  pairings: ControlsState['pairings'],
  found: ConnectedDevice,
): ControllerRef | undefined {
  if (found.controller) return found.controller;
  const { device } = found;
  const name = device.kind === 'midi' ? device.name : device.model;
  return project.controllers.find(
    (controller) =>
      controller.kind === device.kind &&
      controller.name === name &&
      !(controller.id in pairings),
  )?.id;
}

export function deviceName(device: ConnectedDevice['device']): string {
  return device.kind === 'midi' ? device.name : device.model;
}
