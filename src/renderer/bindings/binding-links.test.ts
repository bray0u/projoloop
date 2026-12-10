import { describe, expect, it } from 'vitest';
import { addController } from '../../domain/binding-edits';
import type { ControllerId } from '../../domain/definitions/controls';
import { addEffect } from '../../domain/effect-edits';
import { addMask } from '../../domain/mask-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId, MaskId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { controllerForDevice, reachable, selectionOf } from './binding-links';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const layer = () => project().scenes[0]!.layers[0]!;
  return { store, project, layer };
}

describe('reachable', () => {
  it('is a setting the inspector shows, or a Run action', () => {
    const { project, layer } = setup();
    expect(
      reachable(project(), { kind: 'visibility', layer: layer().id }),
    ).toBe(true);
    expect(reachable(project(), { kind: 'visibility', layer: id(999) })).toBe(
      false,
    );
    expect(reachable(project(), { kind: 'blackout' })).toBe(true);
  });
});

describe('selectionOf', () => {
  it('selects the layer (for its source too) or the effect that owns the target, on the tab that holds it', () => {
    const { store, project, layer } = setup();
    store.commit(addEffect(layer().id, 'color.adjustment', id(70) as EffectId));
    expect(
      selectionOf(project(), { kind: 'visibility', layer: layer().id }),
    ).toEqual({ kind: 'layer', id: layer().id, tab: 'layer' });
    expect(
      selectionOf(project(), {
        kind: 'setting',
        owner: layer().source.id,
        key: 'angle',
      }),
    ).toEqual({ kind: 'layer', id: layer().id, tab: 'source' });
    expect(
      selectionOf(project(), {
        kind: 'setting',
        owner: id(70),
        key: 'brightness',
      }),
    ).toEqual({
      kind: 'effect',
      id: id(70),
      layerId: layer().id,
      tab: 'effect',
    });
  });

  it('selects the layer on its Mask tab for the layer’s own mask', () => {
    const { store, project, layer } = setup();
    store.commit(addMask(layer().id, 'shape', id(73) as MaskId));
    expect(
      selectionOf(project(), {
        kind: 'setting',
        owner: id(73),
        key: 'feather',
      }),
    ).toEqual({ kind: 'layer', id: layer().id, tab: 'mask' });
  });

  it('selects a scene effect, on its Effect or its Mask tab', () => {
    const { store, project } = setup();
    const sceneId = project().scenes[0]!.id;
    store.commit(addEffect(sceneId, 'color.adjustment', id(71) as EffectId));
    store.commit(addMask(id(71) as EffectId, 'shape', id(72) as MaskId));
    const shown = { kind: 'scene-effect', id: id(71), sceneId };
    expect(
      selectionOf(project(), {
        kind: 'setting',
        owner: id(71),
        key: 'brightness',
      }),
    ).toEqual({ ...shown, tab: 'effect' });
    expect(
      selectionOf(project(), {
        kind: 'setting',
        owner: id(72),
        key: 'feather',
      }),
    ).toEqual({ ...shown, tab: 'mask' });
  });

  it('is nothing when the target is gone', () => {
    const { project } = setup();
    expect(
      selectionOf(project(), { kind: 'visibility', layer: id(99) }),
    ).toBeUndefined();
  });
});

describe('controllerForDevice', () => {
  const launchpad = {
    device: { kind: 'midi' as const, port: 'in-1', name: 'Launchpad' },
    controller: undefined,
  };

  it('keeps the controller a paired device feeds', () => {
    const { project } = setup();
    expect(
      controllerForDevice(
        project(),
        {},
        { ...launchpad, controller: 'x' as ControllerId },
      ),
    ).toBe('x');
  });

  it('finds an unpaired controller of the same kind and name', () => {
    const { store, project } = setup();
    store.commit(addController(id(60) as ControllerId, 'midi', 'Launchpad'));
    expect(controllerForDevice(project(), {}, launchpad)).toBe(id(60));
    const paired = {
      [id(60)]: {
        kind: 'midi' as const,
        input: { id: 'in-9', name: 'Launchpad' },
        output: null,
      },
    };
    expect(controllerForDevice(project(), paired, launchpad)).toBeUndefined();
  });

  it('is nothing for a device new to the project', () => {
    const { store, project } = setup();
    store.commit(addController(id(60) as ControllerId, 'gamepad', 'Launchpad'));
    expect(controllerForDevice(project(), {}, launchpad)).toBeUndefined();
  });
});
