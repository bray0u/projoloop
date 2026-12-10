import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLayerSetting } from '../../domain/edits';
import { addMask, setMaskSetting } from '../../domain/mask-edits';
import type { MaskId } from '../../domain/project';
import { settings } from '../../domain/test-effects';
import { openTab, renderScene } from '../test-kit';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const dot = (setting: string) =>
  within(inspector()).queryByRole('button', { name: `${setting}: default` });
const nameOf = (setting: string) =>
  within(inspector()).getByText(setting, { selector: '.setting-label, label' });

function layerView() {
  const view = renderScene({ select: 'layer' });
  const labels = () =>
    view.store.getState().undoStack.map((entry) => entry.label);
  const change = (
    key: 'opacity' | 'blend' | 'visible',
    value: number | string | boolean,
  ) => {
    act(() => {
      view.store.commit(setLayerSetting(view.layer().id, key, value as never));
    });
  };
  return { ...view, labels, change };
}

describe('the edited dot', () => {
  it('shows after the name of a setting not at its default, and a click puts the default back', () => {
    const { layer, labels, change } = layerView();
    expect(dot('Opacity (%)')).toBeNull();
    change('opacity', 0.5);
    const shown = dot('Opacity (%)')!;
    expect(shown).toHaveAttribute('data-tip', 'Click: default');
    expect(shown.previousElementSibling).toHaveTextContent('Opacity');
    fireEvent.click(shown);
    expect(layer().opacity).toBe(1);
    expect(labels()).toEqual(['layer.opacity', 'layer.opacity']);
    expect(dot('Opacity (%)')).toBeNull();
  });

  it('shows on a mask setting saved at 0 when its default is not 0', () => {
    const { layer, store } = layerView();
    const mask = '00000000-0000-4000-8000-000000000960' as MaskId;
    act(() => {
      store.commit(addMask(layer().id, 'shape', mask));
    });
    openTab('Mask');
    expect(dot('Center X (%)')).toBeNull();
    act(() => {
      store.commit(
        setMaskSetting({ id: mask, definitionId: 'shape' }, 'center-x', 0),
      );
    });
    expect(dot('Center X (%)')).not.toBeNull();
  });

  it('is on a switch row too: a click turns the switch back to its default', () => {
    const { layer, change } = layerView();
    change('visible', false);
    fireEvent.click(dot('Visible')!);
    expect(layer().visible).toBe(true);
    expect(
      within(inspector()).getByRole('checkbox', { name: 'Visible' }),
    ).toBeChecked();
  });

  it('is on a list row too', () => {
    const { layer, change } = layerView();
    change('blend', 'add');
    fireEvent.click(dot('Blend')!);
    expect(layer().blend).toBe('normal');
  });
});

describe('a double-click', () => {
  it('on the name puts the default back, and its tooltip says so', () => {
    const { layer, labels, change } = layerView();
    expect(nameOf('Opacity')).toHaveAttribute(
      'data-tip',
      'Opacity (%) · Double-click: default',
    );
    change('opacity', 0.25);
    fireEvent.doubleClick(nameOf('Opacity'));
    expect(layer().opacity).toBe(1);
    expect(labels()).toHaveLength(2);
  });

  it('on the slider puts the default back', () => {
    const { layer, change } = layerView();
    change('opacity', 0.25);
    fireEvent.doubleClick(
      within(inspector()).getByRole('slider', { name: 'Opacity (%)' }),
    );
    expect(layer().opacity).toBe(1);
  });

  it('does nothing on a setting at its default: no Undo step', () => {
    const { labels } = layerView();
    fireEvent.doubleClick(nameOf('Opacity'));
    fireEvent.doubleClick(
      within(inspector()).getByRole('slider', { name: 'Opacity (%)' }),
    );
    expect(labels()).toEqual([]);
  });

  it('on a list’s name puts its default back', () => {
    const { layer, change } = layerView();
    change('blend', 'add');
    fireEvent.doubleClick(nameOf('Blend'));
    expect(layer().blend).toBe('normal');
  });

  it('is left out on a switch’s name: one click already reaches the default', () => {
    const { layer, change } = layerView();
    change('visible', false);
    expect(nameOf('Visible')).toHaveAttribute('data-tip', 'Visible');
    fireEvent.doubleClick(nameOf('Visible'));
    expect(layer().visible).toBe(false);
  });
});

describe('a reset', () => {
  it('leaves a lane on the setting alone: only the saved value changes', () => {
    const { layer, store, change } = layerView();
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Opacity (%) to the timeline' }),
    );
    change('opacity', 0.5);
    fireEvent.click(dot('Opacity (%)')!);
    expect(layer().opacity).toBe(1);
    expect(store.getState().project.scenes[0]!.timeline.lanes).toHaveLength(1);
  });

  it('puts an effect’s setting back with its slider curve, in one Undo step', () => {
    const view = renderScene();
    fireEvent.click(
      screen.getByRole('button', { name: 'Add effect to Layer 1' }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
        'button',
        { name: /^Pixelate/ },
      ),
    );
    const effect = () => view.layer().effects[0]!;
    const before = settings(effect()).size;
    fireEvent.click(
      within(
        within(inspector()).getByRole('group', {
          name: 'Curve of Block size (%)',
        }),
      ).getByRole('button', { name: 'Linear' }),
    );
    expect(dot('Block size (%)')).not.toBeNull();
    fireEvent.change(
      within(inspector()).getByRole('slider', { name: 'Block size (%)' }),
      { target: { value: '20' } },
    );
    const steps = view.store.getState().undoStack.length;
    fireEvent.click(dot('Block size (%)')!);
    expect(settings(effect()).size).toBe(before);
    expect(effect().curves).toBeUndefined();
    expect(view.store.getState().undoStack).toHaveLength(steps + 1);
    view.store.undo();
    expect(effect().curves).toEqual({ size: 'linear' });
  });

  it('gives no dot to the rows under a row: a reaction’s own settings', () => {
    const { change } = layerView();
    change('opacity', 0.5);
    fireEvent.click(
      within(inspector()).getByRole('button', {
        name: 'React: Opacity (%)',
      }),
    );
    const dots = within(inspector()).queryAllByRole('button', {
      name: /: default$/,
    });
    expect(dots.map((entry) => entry.getAttribute('aria-label'))).toEqual([
      'Opacity (%): default',
    ]);
  });
});
