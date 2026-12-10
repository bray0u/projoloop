import { settings } from '../../domain/test-effects';
import {
  act,
  createEvent,
  fireEvent,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addLayer } from '../../domain/edits';
import type { LayerId, SourceId } from '../../domain/project';
import { newGeneratedSource } from '../../domain/sources';
import {
  enter,
  field,
  groupAction,
  pressGroupAction,
  groupNames,
  layerLine,
  overHalf,
  renderScene,
} from '../test-kit';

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

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const addEffect = () =>
  within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' });
function addColorAdjustment() {
  fireEvent.click(addEffect());
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
      'button',
      { name: 'Color adjustment' },
    ),
  );
}
const chain = () =>
  within(hierarchy()).getByRole('list', { name: 'Effects of Layer 1' });
const rows = () => [...chain().querySelectorAll<HTMLElement>('button.row')];
const action = (name: string) =>
  groupAction(inspector(), 'Effect actions', name);
const labels = (store: ReturnType<typeof renderScene>['store']) =>
  store.getState().undoStack.map((entry) => entry.label);

function three() {
  const view = renderScene();
  for (const value of ['10', '20', '30']) {
    addColorAdjustment();
    enter(field('Brightness (%)'), value);
  }
  const brightness = () =>
    view.layer().effects.map((effect) => settings(effect).brightness);
  const selected = () =>
    rows().findIndex((row) => row.getAttribute('aria-pressed') === 'true');
  return { ...view, brightness, selected };
}

const carried = () => ({ setDragImage: vi.fn(), effectAllowed: '' });
const item = (row: HTMLElement) => row.closest('li')!;
const grip = (row: HTMLElement) => item(row).querySelector('.grip')!;
function overPlace(
  kind: 'dragOver' | 'drop',
  onto: Element,
  below: boolean,
  ctrlKey = false,
) {
  const dataTransfer = { dropEffect: '' };
  const event = createEvent[kind](onto, { dataTransfer });
  Object.defineProperty(event, 'ctrlKey', { value: ctrlKey });
  overHalf(event, below ? 'lower' : 'upper');
  const refused = fireEvent(onto, event);
  return { refused, shows: (event as DragEvent).dataTransfer?.dropEffect };
}
const over = (kind: 'dragOver' | 'drop', onto: HTMLElement, below: boolean) =>
  overPlace(kind, item(onto), below).refused;
function dragOver(from: HTMLElement, onto: HTMLElement, below: boolean) {
  fireEvent.dragStart(grip(from), { dataTransfer: carried() });
  return over('dragOver', onto, below);
}
function drop(onto: HTMLElement, below: boolean) {
  over('drop', onto, below);
}

describe('the effect actions', () => {
  it('are buttons in the inspector’s head, each named in its tooltip', () => {
    three();
    expect(groupNames(inspector(), 'Effect actions')).toEqual([
      'Duplicate',
      'Reset to defaults',
      'Delete',
    ]);
    expect(action('Delete')).toHaveAttribute('data-tip', 'Delete');
    expect(action('Delete')).toHaveClass('danger');
    expect(within(inspector()).queryByText(/^Already/)).toBeNull();
  });
});

describe('dragging an effect by its grip', () => {
  it('drops it after the effect it lands on, selected and focused, as one edit', () => {
    const { store, brightness, selected } = three();
    const [first, , last] = rows();
    expect(dragOver(first!, last!, true)).toBe(false);
    expect(item(last!)).toHaveClass('drop-after');
    drop(last!, true);
    expect(brightness()).toEqual([0.2, 0.3, 0.1]);
    expect(rows()[2]).toHaveFocus();
    expect(selected()).toBe(2);
    expect(labels(store).at(-1)).toBe('effect.move');
    expect(chain().querySelector('.drop-after')).toBeNull();
  });

  it('drops it before the effect it lands on', () => {
    const { brightness } = three();
    const [first, , last] = rows();
    dragOver(last!, first!, false);
    expect(item(first!)).toHaveClass('drop-before');
    drop(first!, false);
    expect(brightness()).toEqual([0.3, 0.1, 0.2]);
  });

  it('shows no place and moves nothing where it already is', () => {
    const { store, brightness } = three();
    const [first, second] = rows();
    const before = store.getState().revision;
    expect(dragOver(first!, second!, false)).toBe(true);
    expect(chain().querySelector('[class*=drop-]')).toBeNull();
    drop(second!, false);
    dragOver(first!, first!, true);
    drop(first!, true);
    expect(store.getState().revision).toBe(before);
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
  });

  it('forgets the place it was over once the drag ends', () => {
    const { store } = three();
    const [first, , last] = rows();
    const before = store.getState().revision;
    dragOver(first!, last!, true);
    fireEvent.dragEnd(grip(first!));
    expect(chain().querySelector('.drop-after')).toBeNull();
    drop(last!, true);
    expect(store.getState().revision).toBe(before);
  });

  it('takes the row with it as the drag picture, and names its keys', () => {
    three();
    const [first] = rows();
    const data = carried();
    const start = createEvent.dragStart(grip(first!), { dataTransfer: data });
    fireEvent(grip(first!), start);
    expect(data.setDragImage).toHaveBeenCalledWith(item(first!), 0, 0);
    expect((start as DragEvent).dataTransfer?.effectAllowed).toBe('copyMove');
    expect(grip(first!)).toHaveAttribute(
      'data-tip',
      'Ctrl+drag: copy. Ctrl+C: copy. Ctrl+X: cut. Ctrl+V: paste. Ctrl+D: duplicate. Delete: delete. Alt+Up, Alt+Down: move. Alt+Home, Alt+End: to the top, to the bottom.',
    );
  });

  it('lands first on its layer’s line, last on Add effect, one mark for each', () => {
    const { brightness } = three();
    const line = layerLine('Layer 1').closest('.layer-line')!;
    fireEvent.dragStart(grip(rows()[2]!), { dataTransfer: carried() });
    expect(overPlace('dragOver', line, true).refused).toBe(false);
    expect(item(rows()[0]!)).toHaveClass('drop-before');
    expect(line).not.toHaveClass('drop-after');
    overPlace('drop', line, true);
    expect(brightness()).toEqual([0.3, 0.1, 0.2]);
    const foot = addEffect().closest('.tray-foot')!;
    fireEvent.dragStart(grip(rows()[0]!), { dataTransfer: carried() });
    overPlace('dragOver', foot, false);
    expect(item(rows()[2]!)).toHaveClass('drop-after');
    expect(foot).not.toHaveClass('drop-before');
    overPlace('drop', foot, false);
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
  });

  it('fades the row being dragged until the drag ends', () => {
    three();
    const [first] = rows();
    fireEvent.dragStart(grip(first!), { dataTransfer: carried() });
    expect(item(first!)).toHaveClass('dragging');
    fireEvent.dragEnd(grip(first!));
    expect(item(first!)).not.toHaveClass('dragging');
  });

  it('copies with Ctrl held: the pointer says so, the original stays, the copy is selected', () => {
    const { store, brightness, selected } = three();
    const [first, , last] = rows();
    fireEvent.dragStart(grip(first!), { dataTransfer: carried() });
    expect(overPlace('dragOver', item(last!), true).shows).toBe('move');
    expect(overPlace('dragOver', item(last!), true, true).shows).toBe('copy');
    overPlace('drop', item(last!), true, true);
    expect(brightness()).toEqual([0.1, 0.2, 0.3, 0.1]);
    expect(selected()).toBe(3);
    expect(rows()[3]).toHaveFocus();
    expect(labels(store).at(-1)).toBe('effect.copy');
    act(() => {
      store.undo();
    });
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
  });
});

describe('an effect and another layer', () => {
  const chainOf = (layer: string) =>
    within(hierarchy()).getByRole('list', { name: `Effects of ${layer}` });
  const rowsOf = (layer: string) => [
    ...chainOf(layer).querySelectorAll<HTMLElement>('button.row'),
  ];
  function twoLayers() {
    const view = three();
    act(() => {
      view.store.commit(
        addLayer(
          view.store.getState().project.scenes[0]!.id,
          '00000000-0000-4000-8000-0000000000b1' as LayerId,
          newGeneratedSource(
            'generated.solid-color',
            '00000000-0000-4000-8000-0000000000b2' as SourceId,
          ),
        ),
      );
    });
    const counts = () =>
      view.store
        .getState()
        .project.scenes[0]!.layers.map((layer) => layer.effects.length);
    return { ...view, counts };
  }

  it('is dragged onto the other layer’s line, and is selected there, in one Undo step', () => {
    const { store, counts } = twoLayers();
    const [first] = rowsOf('Layer 1');
    const line = layerLine('Layer 2').closest('.layer-line')!;
    fireEvent.dragStart(grip(first!), { dataTransfer: carried() });
    expect(overPlace('dragOver', line, true).refused).toBe(false);
    overPlace('drop', line, true);
    expect(counts()).toEqual([2, 1]);
    const [moved] = rowsOf('Layer 2');
    expect(moved).toHaveAttribute('aria-pressed', 'true');
    expect(moved).toHaveFocus();
    expect(labels(store).at(-1)).toBe('effect.move');
    act(() => {
      store.undo();
    });
    expect(counts()).toEqual([3, 0]);
    expect(rowsOf('Layer 1')[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('marks one place on a layer with no effect: its Add effect, from its line too', () => {
    twoLayers();
    const [first] = rowsOf('Layer 1');
    const line = layerLine('Layer 2').closest('.layer-line')!;
    const foot = within(hierarchy())
      .getByRole('button', { name: 'Add effect to Layer 2' })
      .closest('.tray-foot')!;
    fireEvent.dragStart(grip(first!), { dataTransfer: carried() });
    for (const place of [line, foot, line]) {
      overPlace('dragOver', place, true);
      expect(foot).toHaveClass('drop-before');
      expect(line).not.toHaveClass('drop-after');
    }
  });

  it('marks a drop on the line of a layer with one effect above that effect: first', () => {
    const { counts } = twoLayers();
    const foot = within(hierarchy())
      .getByRole('button', { name: 'Add effect to Layer 2' })
      .closest('.tray-foot')!;
    fireEvent.dragStart(grip(rowsOf('Layer 1')[0]!), {
      dataTransfer: carried(),
    });
    overPlace('drop', foot, true);
    const line = layerLine('Layer 2').closest('.layer-line')!;
    fireEvent.dragStart(grip(rowsOf('Layer 1')[0]!), {
      dataTransfer: carried(),
    });
    overPlace('dragOver', line, false);
    expect(item(rowsOf('Layer 2')[0]!)).toHaveClass('drop-before');
    overPlace('drop', line, false);
    expect(counts()).toEqual([1, 2]);
    expect(rowsOf('Layer 2')[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('Alt+Up on the first effect takes it into the layer above; Alt+Down brings it back, first', () => {
    const { counts, brightness } = twoLayers();
    fireEvent.keyDown(rowsOf('Layer 1')[0]!, { key: 'ArrowUp', altKey: true });
    expect(counts()).toEqual([2, 1]);
    expect(screen.queryByRole('alert')).toBeNull();
    const [moved] = rowsOf('Layer 2');
    expect(moved).toHaveFocus();
    expect(moved).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(moved!, { key: 'ArrowDown', altKey: true });
    expect(counts()).toEqual([3, 0]);
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
    expect(rowsOf('Layer 1')[0]).toHaveFocus();
  });

  it('Alt+Down on the last effect of the bottom layer still says why it stays', () => {
    twoLayers();
    fireEvent.keyDown(rowsOf('Layer 1')[2]!, {
      key: 'ArrowDown',
      altKey: true,
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Already last');
  });
});

describe('moving an effect from the keyboard', () => {
  it.each([
    ['ArrowUp', [0.1, 0.3, 0.2], 1],
    ['Home', [0.3, 0.1, 0.2], 0],
  ] as const)(
    'Alt+%s on its row moves it and keeps focus on the row',
    (key, after, at) => {
      const { store, brightness, selected } = three();
      fireEvent.keyDown(rows()[2]!, { key, altKey: true });
      expect(brightness()).toEqual(after);
      expect(rows()[at]).toHaveFocus();
      expect(selected()).toBe(at);
      expect(labels(store).at(-1)).toBe('effect.move');
    },
  );

  it.each([
    ['ArrowDown', [0.2, 0.1, 0.3], 1],
    ['End', [0.2, 0.3, 0.1], 2],
  ] as const)(
    'Alt+%s on the first row moves it toward the end',
    (key, after, at) => {
      const { brightness } = three();
      fireEvent.keyDown(rows()[0]!, { key, altKey: true });
      expect(brightness()).toEqual(after);
      expect(rows()[at]).toHaveFocus();
    },
  );

  it('moves the row it is pressed on, even when another effect is selected', () => {
    const { brightness } = three();
    fireEvent.keyDown(rows()[0]!, { key: 'End', altKey: true });
    expect(brightness()).toEqual([0.2, 0.3, 0.1]);
  });

  it('ignores the keys without Alt, and says why at the boundary', () => {
    const { store, brightness } = three();
    const before = store.getState().revision;
    fireEvent.keyDown(rows()[2]!, { key: 'ArrowUp' });
    fireEvent.keyDown(rows()[2]!, { key: 'a', altKey: true });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown(rows()[2]!, { key: 'End', altKey: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Already last');
    fireEvent.keyDown(rows()[0]!, { key: 'Home', altKey: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Already first');
    expect(store.getState().revision).toBe(before);
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
    fireEvent.keyDown(rows()[0]!, { key: 'ArrowDown', altKey: true });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the default for keys it does not use, and prevents it for moves', () => {
    three();
    const plain = fireEvent.keyDown(rows()[2]!, { key: 'ArrowUp' });
    const move = fireEvent.keyDown(rows()[2]!, {
      key: 'ArrowUp',
      altKey: true,
    });
    expect(plain).toBe(true);
    expect(move).toBe(false);
  });

  it('Undo of a move keeps the selected effect selected', () => {
    const { store, brightness, selected } = three();
    fireEvent.keyDown(rows()[2]!, { key: 'Home', altKey: true });
    act(() => {
      store.undo();
    });
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
    expect(selected()).toBe(2);
  });
});

describe('Duplicate', () => {
  it('puts a copy right after the effect, selected and focused, as one edit', () => {
    const { store, layer, selected } = three();
    fireEvent.click(rows()[0]!);
    fireEvent.click(action('Duplicate'));
    const [original, copy] = layer().effects;
    expect(copy).toEqual({ ...original, id: copy?.id });
    expect(copy?.id).not.toBe(original?.id);
    expect(layer().effects).toHaveLength(4);
    expect(selected()).toBe(1);
    expect(rows()[1]).toHaveFocus();
    expect(labels(store).at(-1)).toBe('effect.duplicate');
  });

  it('Undo goes back to the original', () => {
    const { store, selected } = three();
    fireEvent.click(rows()[0]!);
    fireEvent.click(action('Duplicate'));
    act(() => {
      store.undo();
    });
    expect(rows()).toHaveLength(3);
    expect(selected()).toBe(0);
    expect(rows()[0]).toHaveFocus();
  });
});

describe('Reset to defaults', () => {
  it('restores the settings and keeps Bypass', () => {
    const { store, layer } = three();
    enter(field('Gamma'), '2');
    fireEvent.click(
      within(chain()).getAllByRole('button', {
        name: 'Bypass Color adjustment',
      })[2]!,
    );
    fireEvent.click(action('Reset to defaults'));
    expect(layer().effects[2]).toMatchObject({
      bypassed: true,
      parameters: {
        brightness: 0,
        contrast: 0,
        saturation: 0,
        gamma: 1,
        amount: 1,
      },
      masks: [],
    });
    expect(field('Brightness (%)')).toHaveValue('0');
    expect(field('Gamma')).toHaveValue('1');
    expect(labels(store).at(-1)).toBe('effect.reset');
  });

  it('at the defaults it says so and does nothing', () => {
    const { store } = renderScene();
    addColorAdjustment();
    expect(action('Reset to defaults')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(action('Reset to defaults')).toHaveAccessibleDescription(
      'Already at defaults',
    );
    fireEvent.click(action('Reset to defaults'));
    expect(labels(store)).toEqual(['effect.add']);
  });
});

describe('Delete', () => {
  it('removes the effect as one edit and selects and focuses the next one', () => {
    const { store, brightness, selected } = three();
    fireEvent.click(rows()[1]!);
    pressGroupAction(inspector(), 'Effect actions', 'Delete');
    expect(brightness()).toEqual([0.1, 0.3]);
    expect(selected()).toBe(1);
    expect(rows()[1]).toHaveFocus();
    expect(labels(store).at(-1)).toBe('effect.delete');
  });

  it('selects the previous effect when it deletes the last one', () => {
    const { brightness, selected } = three();
    pressGroupAction(inspector(), 'Effect actions', 'Delete');
    expect(brightness()).toEqual([0.1, 0.2]);
    expect(selected()).toBe(1);
    expect(rows()[1]).toHaveFocus();
  });

  it('with no effect left, selects the layer and focuses Add effect', () => {
    renderScene();
    addColorAdjustment();
    pressGroupAction(inspector(), 'Effect actions', 'Delete');
    expect(rows()).toEqual([]);
    expect(addEffect()).toHaveFocus();
    expect(
      within(inspector()).getByRole('heading', { name: 'Layer 1' }),
    ).toBeVisible();
  });

  it('Undo brings the effect back in its place, selected', () => {
    const { store, brightness, selected } = three();
    fireEvent.click(rows()[1]!);
    pressGroupAction(inspector(), 'Effect actions', 'Delete');
    act(() => {
      store.undo();
    });
    expect(brightness()).toEqual([0.1, 0.2, 0.3]);
    expect(selected()).toBe(1);
  });
});
