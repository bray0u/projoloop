import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addEffect } from '../../domain/effect-edits';
import type {
  EffectId,
  LayerId,
  SceneId,
  SourceId,
} from '../../domain/project';
import { addScene } from '../../domain/scene-edits';
import { testId } from '../../domain/test-ids';
import { groupAction, layerLine, renderScene } from '../test-kit';

class QuietResizeObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietResizeObserver);
});

const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const heading = () => within(inspector()).getByRole('heading', { level: 2 });
const sceneEffects = () =>
  screen.getByRole('region', { name: 'Scene effects' });
const press = (on: HTMLElement, key: string, ctrlKey = false) =>
  fireEvent.keyDown(on, { key, ctrlKey });

const FX = testId(3000) as EffectId;

function setup() {
  const view = renderScene({ select: 'layer' });
  const { store, session } = view;
  act(() => {
    store.commit(addEffect(view.layer().id, 'color.adjustment', FX));
    session.select({ kind: 'layer', id: view.layer().id });
  });
  const scene = (n = 0) => store.getState().project.scenes[n]!;
  const names = (n = 0) => scene(n).layers.map((layer) => layer.name);
  const label = () => store.getState().undoStack.at(-1)?.label;
  const effect = () =>
    within(screen.getByRole('navigation', { name: 'Layers' })).getByRole(
      'button',
      { name: 'Color adjustment' },
    );
  return { ...view, scene, names, label, effect };
}

describe('the keys of the Layers column, on a layer', () => {
  it('Ctrl+C then Ctrl+V pastes a copy right above, selected, its row focused', () => {
    const { names, label, scene } = setup();
    press(layerLine('Layer 1'), 'c', true);
    expect(names()).toEqual(['Layer 1']);
    press(layerLine('Layer 1'), 'v', true);
    expect(names()).toEqual(['Layer 1', 'Layer 1 copy']);
    expect(label()).toBe('layer.paste');
    expect(heading()).toHaveTextContent('Layer 1 copy');
    expect(layerLine('Layer 1 copy')).toHaveFocus();
    expect(scene().layers[1]!.effects).toHaveLength(1);
  });

  it('Ctrl+V pastes nothing before a copy', () => {
    const { store } = setup();
    const before = store.getState().revision;
    press(layerLine('Layer 1'), 'v', true);
    expect(store.getState().revision).toBe(before);
  });

  it('Cmd stands for Ctrl', () => {
    const { names } = setup();
    fireEvent.keyDown(layerLine('Layer 1'), { key: 'd', metaKey: true });
    expect(names()).toEqual(['Layer 1', 'Layer 1 copy']);
  });

  it('Ctrl+D duplicates, the copy selected', () => {
    const { names, label } = setup();
    press(layerLine('Layer 1'), 'd', true);
    expect(names()).toEqual(['Layer 1', 'Layer 1 copy']);
    expect(label()).toBe('layer.duplicate');
    expect(heading()).toHaveTextContent('Layer 1 copy');
  });

  it('Ctrl+X removes it at once; Ctrl+V brings it back under its name', () => {
    const { names, label } = setup();
    press(layerLine('Layer 1'), 'd', true);
    press(layerLine('Layer 1 copy'), 'x', true);
    expect(names()).toEqual(['Layer 1']);
    expect(label()).toBe('layer.delete');
    press(layerLine('Layer 1'), 'v', true);
    expect(names()).toEqual(['Layer 1', 'Layer 1 copy']);
  });

  it.each(['Delete', 'Backspace'])(
    '%s arms the Inspector’s Delete; a second press removes the layer',
    (key) => {
      const { names } = setup();
      press(layerLine('Layer 1'), 'd', true);
      press(layerLine('Layer 1 copy'), key);
      const armed = groupAction(inspector(), 'Layer actions', 'Confirm delete');
      expect(armed).toHaveFocus();
      expect(names()).toEqual(['Layer 1', 'Layer 1 copy']);
      press(armed, key);
      expect(names()).toEqual(['Layer 1']);
      expect(layerLine('Layer 1')).toHaveFocus();
    },
  );

  it('Escape on the armed Delete calms it and gives the row its focus back', () => {
    const { names, session } = setup();
    press(layerLine('Layer 1'), 'Delete');
    press(
      groupAction(inspector(), 'Layer actions', 'Confirm delete'),
      'Escape',
    );
    expect(layerLine('Layer 1')).toHaveFocus();
    expect(groupAction(inspector(), 'Layer actions', 'Delete')).not.toHaveClass(
      'armed',
    );
    expect(names()).toEqual(['Layer 1']);
    expect(session.getState().selection).toBeDefined();
  });

  it('Escape clears the selection; then Delete does nothing', () => {
    const { session, names } = setup();
    press(layerLine('Layer 1'), 'Escape');
    expect(session.getState().selection).toBeUndefined();
    press(layerLine('Layer 1'), 'Delete');
    press(layerLine('Layer 1'), 'Delete');
    expect(names()).toEqual(['Layer 1']);
  });

  it('pastes into another scene, on top', () => {
    const { store, session, names, scene } = setup();
    press(layerLine('Layer 1'), 'c', true);
    act(() => {
      store.commit(
        addScene({
          scene: testId(3100) as SceneId,
          layer: testId(3101) as LayerId,
          source: testId(3102) as SourceId,
        }),
      );
      session.selectScene(scene(1).id);
    });
    press(layerLine('Layer 1'), 'v', true);
    expect(names(1)).toEqual(['Layer 1', 'Layer 1 copy']);
    expect(names(0)).toEqual(['Layer 1']);
    expect(scene(1).layers[1]!.effects).toHaveLength(1);
  });
});

describe('the keys of the Layers column, on an effect', () => {
  it('Ctrl+D duplicates it; Ctrl+C and Ctrl+V on the layer paste it last', () => {
    const { effect, scene, label } = setup();
    fireEvent.click(effect());
    press(effect(), 'd', true);
    expect(scene().layers[0]!.effects).toHaveLength(2);
    expect(label()).toBe('effect.duplicate');
    press(document.activeElement as HTMLElement, 'c', true);
    fireEvent.click(layerLine('Layer 1'));
    press(layerLine('Layer 1'), 'v', true);
    expect(scene().layers[0]!.effects).toHaveLength(3);
    expect(label()).toBe('effect.paste');
    expect(heading()).toHaveTextContent('Color adjustment');
    expect(document.activeElement).toHaveAccessibleName('Color adjustment');
  });

  it('pastes into Scene effects with nothing selected', () => {
    const { effect, scene } = setup();
    fireEvent.click(effect());
    press(effect(), 'c', true);
    press(effect(), 'Escape');
    press(effect(), 'v', true);
    expect(scene().effects).toHaveLength(1);
    expect(heading()).toHaveTextContent('Color adjustment · Scene');
  });

  it('Delete arms Delete among the effect’s actions; Ctrl+X removes it', () => {
    const { effect, scene } = setup();
    fireEvent.click(effect());
    press(effect(), 'Delete');
    expect(
      groupAction(inspector(), 'Effect actions', 'Confirm delete'),
    ).toHaveFocus();
    fireEvent.click(effect());
    press(effect(), 'x', true);
    expect(scene().layers[0]!.effects).toHaveLength(0);
  });
});

describe('the keys of the Layers column, on a row reached with the keyboard', () => {
  it('the row becomes selected: Delete arms its own Delete, not the layer’s', () => {
    const { effect } = setup();
    expect(heading()).toHaveTextContent('Layer 1');
    act(() => {
      effect().focus();
    });
    expect(effect()).toHaveAttribute('aria-pressed', 'true');
    expect(effect()).toHaveFocus();
    press(effect(), 'Delete');
    expect(
      groupAction(inspector(), 'Effect actions', 'Confirm delete'),
    ).toHaveFocus();
  });

  it('with nothing selected too', () => {
    const { session, effect } = setup();
    press(layerLine('Layer 1'), 'Escape');
    expect(session.getState().selection).toBeUndefined();
    act(() => {
      effect().focus();
    });
    expect(effect()).toHaveAttribute('aria-pressed', 'true');
  });

  it('after a focus the panel gave itself too', () => {
    setup();
    press(layerLine('Layer 1'), 'c', true);
    press(layerLine('Layer 1'), 'v', true);
    expect(layerLine('Layer 1 copy')).toHaveFocus();
    act(() => {
      layerLine('Layer 1').focus();
    });
    expect(layerLine('Layer 1')).toHaveAttribute('aria-pressed', 'true');
  });

  it('a layer’s row too, from any of its buttons', () => {
    const { effect } = setup();
    fireEvent.click(effect());
    act(() => {
      screen.getByRole('button', { name: 'Hide Layer 1' }).focus();
    });
    expect(layerLine('Layer 1')).toHaveAttribute('aria-pressed', 'true');
  });

  it('the selected row’s own Inspector tab stays when the focus comes back to it', () => {
    const view = setup();
    const { session } = view;
    act(() => {
      session.select({ kind: 'layer', id: view.layer().id, tab: 'mask' });
    });
    const before = session.getState().selection;
    act(() => {
      layerLine('Layer 1').focus();
    });
    expect(session.getState().selection).toBe(before);
  });
});

describe('the keys of the Layers column, elsewhere', () => {
  it('the column takes the focus, out of the Tab order: its keys stay after a click on its empty space', () => {
    setup();
    const column = screen
      .getByRole('navigation', { name: 'Layers' })
      .closest<HTMLElement>('.layers-stack')!;
    expect(column.tabIndex).toBe(-1);
    column.focus();
    expect(column).toHaveFocus();
  });

  it('stay out of a dialog opened from the column', () => {
    const { session, names } = setup();
    press(layerLine('Layer 1'), 'c', true);
    fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
    const picker = screen.getByRole('dialog', { name: 'Add layer' });
    press(within(picker).getByRole('button', { name: 'Gradient' }), 'v', true);
    expect(names()).toEqual(['Layer 1']);
    press(picker, 'Escape');
    expect(session.getState().selection).toBeDefined();
  });

  it('a click on Scene effects’ empty space clears the selection; on a row it does not', () => {
    const { session, effect } = setup();
    fireEvent.click(effect());
    fireEvent.click(sceneEffects());
    expect(session.getState().selection).toBeUndefined();
    fireEvent.click(effect());
    fireEvent.click(
      within(sceneEffects()).getByRole('button', {
        name: 'Add effect to the scene',
      }),
    );
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(session.getState().selection).toBeDefined();
  });
});
