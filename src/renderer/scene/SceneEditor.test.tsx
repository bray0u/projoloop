import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import type { EffectId, LayerId, Scene } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { trialProject } from '../../domain/trial';
import type { SessionStore } from '../app/session-store';
import type { FocusTargets } from './LayersPanel';
import type { PanelDrop } from './layer-drag';
import { panelEdits } from './SceneEditor';
import { renderScene } from '../test-kit';

describe('a drop on the layers panel', () => {
  function edits(changes: boolean) {
    let revision = 0;
    const store = {
      getState: () => ({ revision }),
      commit: vi.fn(() => {
        if (changes) revision += 1;
      }),
    } as unknown as ProjectStore;
    const session = { select: vi.fn() };
    const focus = { focusRow: vi.fn() };
    const made = panelEdits({
      store,
      session: session as unknown as SessionStore,
      focus: focus as unknown as FocusTargets,
      newId: () => 'new',
      scene: {} as Scene,
    });
    return { ...made, session, focus };
  }
  const layerDrop: PanelDrop = {
    kind: 'layer',
    id: 'layer-2' as LayerId,
    to: 0,
    copy: false,
  };
  const effectDrop = {
    kind: 'effect',
    id: 'effect-1' as EffectId,
    landing: { holder: 'layer-2' as LayerId, to: 0 },
    into: { id: 'layer-2', effects: [] },
    copy: false,
  } as unknown as PanelDrop;

  it('a moved layer takes the focus and leaves the selection as it was', () => {
    const { onDrop, session, focus } = edits(true);
    onDrop(layerDrop);
    expect(focus.focusRow).toHaveBeenCalledWith('layer-2');
    expect(session.select).not.toHaveBeenCalled();
  });

  it('a copied layer is selected: the copy, under its new ID', () => {
    const { onDrop, session, focus } = edits(true);
    onDrop({ ...layerDrop, copy: true });
    expect(focus.focusRow).toHaveBeenCalledWith('new');
    expect(session.select).toHaveBeenCalledWith({ kind: 'layer', id: 'new' });
  });

  it('a moved effect is selected where it landed', () => {
    const { onDrop, session } = edits(true);
    onDrop(effectDrop);
    expect(session.select).toHaveBeenCalledWith({
      kind: 'effect',
      id: 'effect-1',
      layerId: 'layer-2',
    });
  });

  it('a drop that changes nothing selects nothing', () => {
    const { onDrop, session, focus } = edits(false);
    onDrop(effectDrop);
    expect(session.select).not.toHaveBeenCalled();
    expect(focus.focusRow).not.toHaveBeenCalled();
  });
});

describe('Show mask, asked for a part with no mask', () => {
  it('is not shown, and the asking is dropped', () => {
    const { session, calls, layer } = renderScene({ select: 'layer' });
    expect(layer().masks).toEqual([]);
    act(() => {
      session.showMask(layer().id);
    });
    expect(calls.masks).toEqual([]);
    expect(session.getState().shownMask).toBeUndefined();
  });
});

describe('an effect tried before it is added', () => {
  it('comes under new IDs on each try, so an effect that keeps frames starts empty', () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const { tryAdding } = panelEdits({
      store: {} as ProjectStore,
      session: {} as SessionStore,
      focus: {} as FocusTargets,
      newId: sequentialIds(0x9000),
      scene,
    });
    const tried = () =>
      trialProject(
        project,
        tryAdding(scene.layers[0]!, 'color.adjustment', undefined),
      ).scenes[0]!.layers[0]!.effects[0]!.id;
    const first = tried();
    expect(tried()).not.toBe(first);
  });
});
