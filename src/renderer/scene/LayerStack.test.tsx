import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PointId } from '../../domain/timeline';
import { EyeIcon, EyeOffIcon } from '../ui/icons';
import { addPoint } from '../../domain/timeline-edits';
import {
  enter,
  field,
  groupAction,
  pressGroupAction,
  groupNames,
  layerLine,
  openTab,
  overHalf,
  renderScene,
} from '../test-kit';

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

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const row = (name: string) => within(hierarchy()).getByRole('button', { name });
const layerNames = () =>
  within(hierarchy())
    .getAllByRole('button', { name: /^Layer / })
    .map((button) => button.querySelector('.row-layer')?.textContent);
const click = (element: HTMLElement) => {
  fireEvent.click(element);
};

const actions = () => groupNames(inspector(), 'Layer actions');

function addLayer(source: 'Solid color' | 'Gradient' | 'Custom shader') {
  click(row('Add layer'));
  const picker = screen.getByRole('dialog', { name: 'Add layer' });
  click(within(picker).getByRole('button', { name: source }));
}

describe('Add layer', () => {
  it('opens the picker with the built sources, media first, the search focused', () => {
    renderScene();
    click(row('Add layer'));
    const picker = screen.getByRole('dialog', { name: 'Add layer' });
    expect(
      [...picker.querySelectorAll('.card-name')].map(
        (name) => name.textContent,
      ),
    ).toEqual([
      'File…',
      'Playlist…',
      'Image sequence…',
      'Camera input',
      'Screen capture',
      'Solid color',
      'Gradient',
      'Text',
      'Custom shader',
    ]);
    expect(
      within(picker).getByRole('textbox', { name: 'Search visual sources' }),
    ).toHaveFocus();
    expect(
      within(
        within(picker).getByRole('navigation', {
          name: 'Kinds of visual source',
        }),
      )
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['All9', 'Media3', 'Capture2', 'Generated4']);
    expect(
      within(picker).getByRole('button', { name: 'Solid color' }),
    ).toHaveAccessibleDescription('One color over the whole frame');
    expect(
      within(picker).getByText('Choose the visual source for the new layer.'),
    ).toBeVisible();
    expect(row('Add layer')).toHaveAttribute('aria-expanded', 'true');
  });

  it('takes two Custom shaders in a scene; a third is off at the card and refused with its reason', () => {
    const { store } = renderScene();
    addLayer('Custom shader');
    addLayer('Custom shader');
    expect(layerNames()).toEqual(['Layer 3', 'Layer 2', 'Layer 1']);
    const why =
      'This scene is at its custom shader limit: 2 (Settings › Render)';
    expect(within(hierarchy()).queryByRole('alert')).toBeNull();
    click(row('Add layer'));
    const picker = screen.getByRole('dialog', { name: 'Add layer' });
    const card = within(picker).getByRole('button', { name: 'Custom shader' });
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(card).toHaveAccessibleDescription(why);
    click(card);
    expect(screen.getByRole('dialog', { name: 'Add layer' })).toBeVisible();
    const search = within(picker).getByRole('textbox');
    fireEvent.change(search, { target: { value: 'custom' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(store.getState().project.scenes[0]?.layers).toHaveLength(3);
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    click(groupAction(inspector(), 'Layer actions', 'Duplicate'));
    expect(store.getState().project.scenes[0]?.layers).toHaveLength(3);
    expect(within(hierarchy()).getByRole('alert')).toHaveTextContent(why);

    openTab('Source');
    click(within(inspector()).getByRole('button', { name: 'Change source…' }));
    expect(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Custom shader',
      }),
    ).not.toHaveAttribute('aria-disabled');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    click(row('Hide Layer 1'));
    expect(within(hierarchy()).queryByRole('alert')).toBeNull();
  });

  it('follows the computer’s limit at once, and names a scene over it in the Layers title', () => {
    const { store, shaderLimit } = renderScene();
    const shaders = () =>
      store
        .getState()
        .project.scenes[0]!.layers.filter(
          (layer) => layer.source.definitionId === 'generated.shader',
        ).length;
    act(() => {
      shaderLimit.save(3);
    });
    addLayer('Custom shader');
    addLayer('Custom shader');
    addLayer('Custom shader');
    expect(shaders()).toBe(3);
    expect(within(hierarchy()).queryByText(/limit/)).toBeNull();
    act(() => {
      shaderLimit.save(1);
    });
    expect(
      within(hierarchy()).getByText('Layers · 3 custom shaders, limit 1'),
    ).toBeVisible();
    click(row('Add layer'));
    const picker = screen.getByRole('dialog', { name: 'Add layer' });
    expect(
      within(picker).getByRole('button', { name: 'Custom shader' }),
    ).toHaveAccessibleDescription(
      'This scene is at its custom shader limit: 1 (Settings › Render)',
    );
  });

  it('drops the refused-shader sentence when another scene shows', () => {
    const { store } = renderScene();
    const scenes = within(screen.getByRole('navigation', { name: 'Scenes' }));
    expect(within(hierarchy()).queryByRole('alert')).toBeNull();
    click(screen.getByRole('button', { name: 'Add scene' }));
    click(scenes.getByRole('tab', { name: 'Scene 1' }));
    addLayer('Custom shader');
    addLayer('Custom shader');
    click(groupAction(inspector(), 'Layer actions', 'Duplicate'));
    expect(store.getState().project.scenes[0]?.layers).toHaveLength(3);
    expect(within(hierarchy()).getByRole('alert')).toBeVisible();
    click(scenes.getByRole('tab', { name: 'Scene 2' }));
    expect(within(hierarchy()).queryByRole('alert')).toBeNull();
    click(scenes.getByRole('tab', { name: 'Scene 1' }));
    expect(within(hierarchy()).queryByRole('alert')).toBeNull();
  });

  it('finds a source by a word of its line, and Enter adds it', () => {
    const { layer } = renderScene();
    click(row('Add layer'));
    const search = screen.getByRole('textbox', {
      name: 'Search visual sources',
    });
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(
      within(screen.getByRole('dialog')).getByRole('status'),
    ).toHaveTextContent('No visual source matches “zzz”.');
    fireEvent.change(search, { target: { value: 'blending' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(layerNames()).toEqual(['Layer 2', 'Layer 1']);
    expect(layer().source.definitionId).toBe('generated.gradient');
  });

  it('creates the layer on top only after a source is chosen, and selects it, its source on the Source tab', () => {
    const { store } = renderScene();
    addLayer('Solid color');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(layerNames()).toEqual(['Layer 2', 'Layer 1']);
    expect(
      within(inspector()).getByRole('heading', { name: 'Layer 2' }),
    ).toBeVisible();
    openTab('Source');
    expect(field('Color')).toHaveValue('#FFFFFF');
    expect(store.getState().undoStack.at(-1)?.label).toBe('layer.add');
  });

  it('cancels with Escape, Close, or a press outside, creating nothing and returning focus', () => {
    const { store } = renderScene();
    click(row('Add layer'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row('Add layer')).toHaveFocus();
    click(row('Add layer'));
    click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Close',
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row('Add layer')).toHaveFocus();
    click(row('Add layer'));
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.getState().revision).toBe(0);
  });
});

describe('the layer stack', () => {
  it('moves a layer with Alt+arrows on its row; Up goes toward the top', () => {
    renderScene();
    addLayer('Solid color');
    fireEvent.keyDown(layerLine('Layer 1'), { key: 'ArrowUp', altKey: true });
    expect(layerNames()).toEqual(['Layer 1', 'Layer 2']);
    expect(layerLine('Layer 1')).toHaveFocus();
    fireEvent.keyDown(layerLine('Layer 1'), { key: 'End', altKey: true });
    expect(layerNames()).toEqual(['Layer 2', 'Layer 1']);
  });

  it('renames, blends, hides, duplicates, and deletes from the layer inspector', () => {
    const { store } = renderScene({ select: 'layer' });
    enter(field('Name'), 'Background');
    click(within(inspector()).getByRole('combobox', { name: 'Blend' }));
    click(
      within(
        screen.getByRole('dialog', { name: 'Blend: Background' }),
      ).getByRole('button', { name: 'Multiply' }),
    );
    click(within(inspector()).getByRole('checkbox', { name: 'Visible' }));
    expect(layerLine('Background')).toHaveClass('off');
    expect(row('Show Background')).toHaveAttribute('aria-pressed', 'false');
    expect(store.getState().project.scenes[0]?.layers[0]?.blend).toBe(
      'multiply',
    );

    expect(actions()).toEqual(['Duplicate', 'Delete']);
    click(groupAction(inspector(), 'Layer actions', 'Duplicate'));
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Background copy',
      }),
    ).toBeVisible();

    pressGroupAction(inspector(), 'Layer actions', 'Delete');
    expect(
      within(inspector()).getByRole('heading', { name: 'Background' }),
    ).toBeVisible();
    pressGroupAction(inspector(), 'Layer actions', 'Delete');
    expect(
      within(inspector()).getByRole('heading', { name: /^Timeline of / }),
    ).toBeVisible();
    expect(row('Add layer')).toHaveFocus();
  });

  it('refuses an empty layer name and keeps the old one', () => {
    const { store } = renderScene({ select: 'layer' });
    enter(field('Name'), '   ');
    expect(store.getState().project.scenes[0]?.layers[0]?.name).toBe('Layer 1');
  });

  it('says why a keyboard move does nothing at the ends of the stack', () => {
    const { store } = renderScene({ select: 'layer' });
    addLayer('Solid color');
    const before = store.getState().revision;
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown(layerLine('Layer 2'), { key: 'ArrowUp', altKey: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Already at the top');
    fireEvent.keyDown(layerLine('Layer 1'), { key: 'End', altKey: true });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Already at the bottom',
    );
    expect(store.getState().revision).toBe(before);
    fireEvent.keyDown(layerLine('Layer 1'), { key: 'ArrowUp', altKey: true });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
  });

  it('the dot hides and shows a layer: one edit each, the row dimmed', () => {
    const { store, layer, session } = renderScene();
    click(row('Hide Layer 1'));
    expect(layer().visible).toBe(false);
    expect(layerLine('Layer 1')).toHaveClass('off');
    expect(row('Show Layer 1')).toHaveAttribute('aria-pressed', 'false');
    click(row('Show Layer 1'));
    expect(row('Hide Layer 1')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Hide Layer 1')).toHaveAttribute('data-tip', 'Hide Layer 1');
    expect(layerLine('Layer 1')).not.toHaveClass('off');
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'layer.visible',
      'layer.visible',
    ]);
    expect(session.getState().selection).toBeUndefined();
  });

  it('the dot of a shown layer is an eye, of a hidden one an eye crossed out', () => {
    renderScene();
    const drawn = (Icon: () => React.JSX.Element) =>
      render(<Icon />, { container: document.createElement('div') }).container
        .innerHTML;
    const sign = (name: string) => row(name).querySelector('svg')!.outerHTML;
    expect(drawn(EyeIcon)).not.toBe(drawn(EyeOffIcon));
    expect(sign('Hide Layer 1')).toBe(drawn(EyeIcon));
    click(row('Hide Layer 1'));
    expect(sign('Show Layer 1')).toBe(drawn(EyeOffIcon));
  });

  it('says on the dot that the Timeline drives it', () => {
    const { store, layer } = renderScene();
    act(() => {
      store.commit(
        addPoint(
          store.getState().project.scenes[0]!.id,
          { owner: layer().id, key: 'visible' },
          {
            id: '00000000-0000-4000-8000-0000000000a1' as PointId,
            beat: 0,
            value: true,
            shape: 'step',
          },
        ),
      );
    });
    expect(row('Hide Layer 1')).toHaveAttribute(
      'data-tip',
      'Hide Layer 1 (the Timeline drives it)',
    );
  });

  it('shows the source on its layer’s line, the kind lighter; no help line under the list', () => {
    renderScene();
    const line = layerLine('Layer 1');
    expect(line.querySelector('.row-layer')).toHaveTextContent('Layer 1');
    expect(line.querySelector('.row-kind')).toHaveTextContent('- Gradient');
    expect(hierarchy().querySelector('.hint')).toBeNull();
    expect(row('Add layer')).toHaveTextContent('+ Layer');
  });
});

describe('dragging a layer by its grip', () => {
  const item = (name: string) => layerLine(name).closest('li')!;
  const over = (kind: 'dragOver' | 'drop', name: string, below: boolean) => {
    const event = createEvent[kind](item(name), {
      dataTransfer: { dropEffect: '' },
    });
    overHalf(event, below ? 'lower' : 'upper');
    return fireEvent(item(name), event);
  };
  const start = (name: string) => {
    fireEvent.dragStart(item(name).querySelector('.grip')!, {
      dataTransfer: { setDragImage: vi.fn(), effectAllowed: '' },
    });
  };
  function three() {
    const view = renderScene();
    addLayer('Solid color');
    addLayer('Solid color');
    expect(layerNames()).toEqual(['Layer 3', 'Layer 2', 'Layer 1']);
    return view;
  }

  it('drops it under the layer it lands on, as the panel shows them', () => {
    const { store } = three();
    start('Layer 3');
    expect(over('dragOver', 'Layer 1', true)).toBe(false);
    expect(item('Layer 1')).toHaveClass('drop-after');
    over('drop', 'Layer 1', true);
    expect(layerNames()).toEqual(['Layer 2', 'Layer 1', 'Layer 3']);
    expect(layerLine('Layer 3')).toHaveFocus();
    expect(store.getState().undoStack.at(-1)?.label).toBe('layer.move');
    expect(hierarchy().querySelector('[class*=drop-]')).toBeNull();
  });

  it('drops it with the focus on it, the selection left where it was', () => {
    const { store, session } = three();
    const second = store
      .getState()
      .project.scenes[0]!.layers.find((layer) => layer.name === 'Layer 2')!;
    act(() => {
      session.select({ kind: 'layer', id: second.id });
      layerLine('Layer 3').blur();
    });
    expect(layerLine('Layer 3')).not.toHaveFocus();
    const keyboard = vi
      .spyOn(HTMLElement.prototype, 'matches')
      .mockImplementation(function (this: HTMLElement, selector: string) {
        return (
          selector === ':focus-visible' ||
          Element.prototype.matches.call(this, selector)
        );
      });
    start('Layer 3');
    over('dragOver', 'Layer 1', true);
    over('drop', 'Layer 1', true);
    keyboard.mockRestore();
    expect(layerLine('Layer 3')).toHaveFocus();
    expect(session.getState().selection).toEqual({
      kind: 'layer',
      id: second.id,
    });
  });

  it('drops it above the layer it lands on', () => {
    three();
    start('Layer 1');
    over('dragOver', 'Layer 3', false);
    expect(item('Layer 3')).toHaveClass('drop-before');
    over('drop', 'Layer 3', false);
    expect(layerNames()).toEqual(['Layer 1', 'Layer 3', 'Layer 2']);
  });

  it('with nothing laid out (no sizes), keeps the last place marked away from the list, and drops there on a release anywhere', () => {
    three();
    start('Layer 3');
    over('dragOver', 'Layer 1', true);
    const away = screen.getByRole('img', { name: 'Preview of Scene 1' });
    const passing = createEvent.dragOver(away, {
      dataTransfer: { dropEffect: '' },
    });
    fireEvent(away, passing);
    expect(passing.defaultPrevented).toBe(true);
    expect(item('Layer 1')).toHaveClass('drop-after');
    fireEvent.drop(away, { dataTransfer: { dropEffect: '' } });
    expect(layerNames()).toEqual(['Layer 2', 'Layer 1', 'Layer 3']);
    expect(hierarchy().querySelector('[class*=drop-]')).toBeNull();
  });

  it('drops nothing on a release anywhere before a place was marked', () => {
    const { store } = three();
    const before = store.getState().revision;
    start('Layer 3');
    const away = screen.getByRole('img', { name: 'Preview of Scene 1' });
    fireEvent.drop(away, { dataTransfer: { dropEffect: '' } });
    expect(store.getState().revision).toBe(before);
  });

  it('moves nothing where it already is, and never lands in an effect chain', () => {
    const { store } = three();
    const before = store.getState().revision;
    start('Layer 2');
    expect(over('dragOver', 'Layer 3', true)).toBe(true);
    expect(hierarchy().querySelector('[class*=drop-]')).toBeNull();
    over('drop', 'Layer 3', true);
    over('drop', 'Layer 2', false);
    expect(store.getState().revision).toBe(before);
  });
});

describe('the layers panel in a narrow window', () => {
  it('opens and closes behind its button', () => {
    renderScene();
    const toggle = screen.getByRole('button', { name: 'Layers panel' });
    const view = toggle.closest('main')!;
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(view).not.toHaveClass('layers-open');
    click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(view).toHaveClass('scene-view', 'layers-open');
    click(toggle);
    expect(view).not.toHaveClass('layers-open');
  });
});
