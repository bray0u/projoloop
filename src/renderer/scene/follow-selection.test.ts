import { describe, expect, it } from 'vitest';
import {
  addEffect,
  deleteEffect,
  duplicateEffect,
  moveEffect,
  placeEffect,
  resetEffect,
} from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import { addLayer, deleteLayer } from '../../domain/edits';
import type {
  EffectId,
  LayerId,
  SceneId,
  SourceId,
} from '../../domain/project';
import {
  addScene,
  deleteScene,
  duplicateLayer,
} from '../../domain/scene-edits';
import { newGeneratedSource } from '../../domain/sources';
import {
  createProjectStore,
  type ProjectState,
} from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { followChange } from './follow-selection';
import type { Selection } from '../app/session-store';

const effectId = (n: number) =>
  `00000000-0000-4000-8000-0000000000e${String(n)}` as EffectId;
const [A, B, C] = [effectId(1), effectId(2), effectId(3)];
const COPY = effectId(9);

function setup(effects: EffectId[] = [A, B, C]) {
  const project = createNewProject(sequentialIds());
  const layerId = project.scenes[0]!.layers[0]!.id;
  const store = createProjectStore(project);
  for (const id of effects)
    store.commit(addEffect(layerId, 'color.adjustment', id));
  const after = (act: () => void, selection: Selection | undefined) => {
    const previous: ProjectState = store.getState();
    act();
    return followChange(previous, store.getState(), selection);
  };
  const effect = (id: EffectId): Selection => ({ kind: 'effect', id, layerId });
  const layer: Selection = { kind: 'layer', id: layerId };
  return { store, layerId, after, effect, layer };
}

describe('followChange', () => {
  it('decides nothing when the project did not change', () => {
    const { store, after, effect } = setup();
    expect(after(() => store.commit(moveEffect(A, 'first')), effect(A))).toBe(
      undefined,
    );
  });

  it('decides nothing for a change that keeps the selected effect', () => {
    const { store, after, effect } = setup();
    expect(after(() => store.commit(moveEffect(B, 'first')), effect(B))).toBe(
      undefined,
    );
    expect(after(() => store.commit(resetEffect(B)), effect(B))).toBe(
      undefined,
    );
    expect(
      after(() => {
        store.undo();
      }, effect(B)),
    ).toBe(undefined);
  });

  it('decides nothing when the selection is not an effect', () => {
    const { store, after, layer } = setup();
    expect(after(() => store.commit(deleteEffect(B)), layer)).toBe(undefined);
  });

  it('selects an effect that appears, on its Effect tab: added, duplicated, or brought back', () => {
    const { store, layerId, after, effect, layer } = setup([A]);
    const opened = (id: EffectId) => ({ ...effect(id), tab: 'effect' });
    const added = { selection: opened(B), focus: undefined };
    expect(
      after(
        () => store.commit(addEffect(layerId, 'color.adjustment', B)),
        layer,
      ),
    ).toEqual(added);
    expect(
      after(
        () => store.commit(duplicateEffect(A, COPY, sequentialIds(900))),
        effect(A),
      ),
    ).toEqual({ selection: opened(COPY), focus: undefined });
    store.commit(deleteEffect(A));
    expect(
      after(() => {
        store.undo();
      }, layer),
    ).toEqual({
      selection: opened(A),
      focus: undefined,
    });
  });

  it('after Delete, selects and focuses the next effect, else the previous one', () => {
    const { store, after, effect } = setup();
    expect(after(() => store.commit(deleteEffect(B)), effect(B))).toEqual({
      selection: effect(C),
      focus: 'row',
    });
    expect(after(() => store.commit(deleteEffect(C)), effect(C))).toEqual({
      selection: effect(A),
      focus: 'row',
    });
  });

  it('after the last Delete, selects the layer and focuses Add effect', () => {
    const { store, after, effect, layer } = setup([A]);
    expect(after(() => store.commit(deleteEffect(A)), effect(A))).toEqual({
      selection: layer,
      focus: 'add',
    });
  });

  it('Redo of Delete works like Delete', () => {
    const { store, after, effect } = setup();
    store.commit(deleteEffect(B));
    store.undo();
    expect(
      after(() => {
        store.redo();
      }, effect(B)),
    ).toEqual({
      selection: effect(C),
      focus: 'row',
    });
  });

  it('Undo of Add selects the layer and focuses Add effect, even with other effects', () => {
    const { store, after, effect, layer } = setup();
    expect(
      after(() => {
        store.undo();
      }, effect(C)),
    ).toEqual({
      selection: layer,
      focus: 'add',
    });
  });

  it('Undo of Duplicate goes back to the original', () => {
    const { store, after, effect } = setup();
    store.commit(duplicateEffect(A, COPY, sequentialIds(900)));
    expect(
      after(() => {
        store.undo();
      }, effect(COPY)),
    ).toEqual({
      selection: effect(A),
      focus: 'row',
    });
  });

  it('a second Undo of Add in a row also goes to Add effect', () => {
    const { store, after, effect, layer } = setup();
    store.undo();
    expect(
      after(() => {
        store.undo();
      }, effect(B)),
    ).toEqual({ selection: layer, focus: 'add' });
  });

  it('decides nothing for a selected effect its layer never had', () => {
    const { store, after, layerId } = setup();
    const stale: Selection = { kind: 'effect', id: COPY, layerId };
    expect(after(() => store.commit(deleteEffect(B)), stale)).toBe(undefined);
  });

  it('decides nothing for a selected effect that was not in the project', () => {
    const { store, after } = setup();
    const stale: Selection = {
      kind: 'effect',
      id: COPY,
      layerId: COPY as never,
    };
    expect(after(() => store.commit(deleteEffect(B)), stale)).toBe(undefined);
  });

  it('goes to the Add layer action when the selected effect went with the last layer', () => {
    const { store, after, effect } = setup();
    const dropLayer = {
      label: 'effect.delete' as const,
      change: (project: { scenes: { layers: unknown[] }[] }) => {
        project.scenes[0]?.layers.splice(0, 1);
      },
    };
    expect(after(() => store.commit(dropLayer), effect(B))).toEqual({
      selection: undefined,
      focus: 'add-layer',
    });
  });

  it('a commit right after an Undo is not taken for an Undo', () => {
    const { store, after, effect } = setup();
    store.commit(duplicateEffect(A, COPY, sequentialIds(900)));
    store.commit(moveEffect(C, 'first'));
    store.undo();
    expect(after(() => store.commit(deleteEffect(COPY)), effect(COPY))).toEqual(
      { selection: effect(B), focus: 'row' },
    );
  });
});

describe('followChange on layers', () => {
  const layerId = (n: number) =>
    `00000000-0000-4000-8000-0000000000a${String(n)}` as LayerId;
  const sourceId = (n: number) =>
    `00000000-0000-4000-8000-0000000000b${String(n)}` as SourceId;
  const solid = (n: number) =>
    newGeneratedSource('generated.solid-color', sourceId(n));

  it('after a layer’s Delete, selects the one that took its place', () => {
    const { store, after } = setup([]);
    const sceneId = store.getState().project.scenes[0]!.id;
    store.commit(addLayer(sceneId, layerId(1), solid(1)));
    store.commit(addLayer(sceneId, layerId(2), solid(2)));
    const [bottom, middle, top] = store.getState().project.scenes[0]!.layers;
    expect(
      after(() => store.commit(deleteLayer(middle!.id)), {
        kind: 'layer',
        id: middle!.id,
      }),
    ).toEqual({ selection: { kind: 'layer', id: top!.id }, focus: 'row' });
    expect(
      after(() => store.commit(deleteLayer(top!.id)), {
        kind: 'layer',
        id: top!.id,
      }),
    ).toEqual({ selection: { kind: 'layer', id: bottom!.id }, focus: 'row' });
  });

  it('selects a layer that appears, on its Layer tab: added, duplicated, or brought back', () => {
    const { store, after } = setup([]);
    const sceneId = store.getState().project.scenes[0]!.id;
    const opened = (id: LayerId) => ({
      selection: { kind: 'layer', id, tab: 'layer' },
      focus: 'row',
    });
    expect(
      after(
        () => store.commit(addLayer(sceneId, layerId(1), solid(1))),
        undefined,
      ),
    ).toEqual(opened(layerId(1)));
    const followed = after(
      () => store.commit(duplicateLayer(layerId(1), sequentialIds(0x900))),
      undefined,
    );
    const copy = store
      .getState()
      .project.scenes[0]!.layers.find((layer) => layer.name.endsWith('copy'))!;
    expect(followed).toEqual(opened(copy.id));
    store.commit(deleteLayer(layerId(1)));
    expect(
      after(() => {
        store.undo();
      }, undefined),
    ).toEqual(opened(layerId(1)));
  });

  it('selects nothing new when two layers come back at once', () => {
    const { store, after } = setup([]);
    const scene = '00000000-0000-4000-8000-0000000000c1' as SceneId;
    store.commit(addScene({ scene, layer: layerId(1), source: sourceId(1) }));
    store.commit(addLayer(scene, layerId(2), solid(2)));
    store.commit(deleteScene(scene));
    const followed = after(() => {
      store.undo();
    }, undefined);
    expect(followed?.selection?.kind).not.toBe('layer');
  });
});

describe('followChange on the scene’s own effects', () => {
  function scene() {
    const kit = setup([]);
    const sceneId = kit.store.getState().project.scenes[0]!.id;
    const own = (id: EffectId): Selection => ({
      kind: 'scene-effect',
      id,
      sceneId,
    });
    return { ...kit, sceneId, own };
  }

  it('selects a scene effect that appears, on its Effect tab', () => {
    const { store, after, sceneId, own } = scene();
    expect(
      after(
        () => store.commit(addEffect(sceneId, 'color.adjustment', A)),
        undefined,
      ),
    ).toEqual({ selection: { ...own(A), tab: 'effect' }, focus: undefined });
  });

  it('after Delete, goes to the next scene effect, then the scene’s Add effect', () => {
    const { store, after, sceneId, own } = scene();
    store.commit(addEffect(sceneId, 'color.adjustment', A));
    store.commit(addEffect(sceneId, 'color.adjustment', B));
    expect(after(() => store.commit(deleteEffect(A)), own(A))).toEqual({
      selection: own(B),
      focus: 'row',
    });
    expect(after(() => store.commit(deleteEffect(B)), own(B))).toEqual({
      selection: undefined,
      focus: 'add',
      sceneId,
    });
  });

  it('keeps an effect selected as it moves between the scene and a layer', () => {
    const { store, after, sceneId, own, layerId, effect } = scene();
    store.commit(addEffect(sceneId, 'color.adjustment', A));
    expect(
      after(
        () => store.commit(placeEffect(A, { holder: layerId, to: 0 })),
        own(A),
      ),
    ).toEqual({ selection: effect(A), focus: 'row' });
    expect(
      after(
        () => store.commit(placeEffect(A, { holder: sceneId, to: 0 })),
        effect(A),
      ),
    ).toEqual({ selection: own(A), focus: 'row' });
  });

  it('keeps an effect selected as it moves to another layer', () => {
    const { store, after, sceneId, layerId, effect } = scene();
    const other = '00000000-0000-4000-8000-0000000000f1' as LayerId;
    store.commit(
      addLayer(
        sceneId,
        other,
        newGeneratedSource(
          'generated.solid-color',
          '00000000-0000-4000-8000-0000000000f2' as SourceId,
        ),
      ),
    );
    store.commit(addEffect(layerId, 'color.adjustment', A));
    expect(
      after(
        () => store.commit(placeEffect(A, { holder: other, to: 0 })),
        effect(A),
      ),
    ).toEqual({
      selection: { kind: 'effect', id: A, layerId: other },
      focus: 'row',
    });
  });
});
