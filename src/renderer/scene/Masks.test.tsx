import { byTip, queryByTip } from '../test-kit';
import {
  act,
  createEvent,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addBinding } from '../../domain/binding-edits';
import { allTargets, newBinding, targetKey } from '../../domain/bindings';
import {
  KEYBOARD,
  type BindingId,
  type BindingTarget,
} from '../../domain/definitions/controls';
import { addLayer } from '../../domain/edits';
import { editText } from '../../domain/edit-text';
import { setMaskWay } from '../../domain/mask-edits';
import {
  parseProject,
  type LayerId,
  type SourceId,
} from '../../domain/project';
import { newGeneratedSource } from '../../domain/sources';
import { testId } from '../../domain/test-ids';
import { selectionOf } from '../bindings/binding-links';
import { targetText } from '../bindings/binding-words';
import {
  enter,
  field,
  groupAction,
  inspectorTab,
  openTab,
  overHalf,
  renderScene,
  chooseIn,
} from '../test-kit';

vi.mock('../../masks/format/files', async (original) => {
  const { FILES } = await original<typeof import('../../masks/format/files')>();
  const stripes = await import('../../masks/format/test-stripes');
  return { FILES: { ...FILES, '../drawn/stripes.ts': stripes } };
});

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const panel = () => within(inspector()).getByRole('tabpanel', { name: 'Mask' });
const block = (label: string) =>
  within(panel()).getByRole('group', { name: label });
const kindOf = (label: string) =>
  within(block(label)).getByRole('combobox', { name: 'Kind' });
const showMask = () => screen.queryByRole('button', { name: 'Show mask' });

function addKind(name: string) {
  openTab('Mask');
  fireEvent.click(within(panel()).getByRole('button', { name: 'Add mask' }));
  fireEvent.click(within(maskPicker()!).getByRole('button', { name }));
}

const maskPicker = () => screen.queryByRole('dialog', { name: 'Add mask' });

function deleteBlock(label: string) {
  fireEvent.click(
    within(block(label)).getByRole('button', { name: `Delete ${label}` }),
  );
  fireEvent.click(
    within(block(label)).getByRole('button', { name: 'Confirm delete' }),
  );
}

function add(name: string) {
  fireEvent.click(
    within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' }),
  );
  const picker = screen.getByRole('dialog', { name: 'Add effect' });
  fireEvent.click(within(picker).getByRole('button', { name }));
}

function withEffect(options: { controls?: boolean } = {}) {
  const view = renderScene(options);
  add('Color adjustment');
  const effect = () => view.layer().effects[0]!;
  const mask = () => effect().masks[0];
  const lastEdit = () =>
    editText(view.store.getState().undoStack.at(-1)!.label);
  return { ...view, effect, mask, lastEdit };
}

const answer = (title: string, name: string) => {
  fireEvent.click(
    within(screen.getByRole('dialog', { name: title })).getByRole('button', {
      name,
    }),
  );
};

describe('the Mask tab of an effect', () => {
  it('holds a Shape mask on a new Cut, so it cuts that shape at once', () => {
    const view = renderScene();
    add('Cut');
    openTab('Mask');
    expect(kindOf('Shape mask')).toHaveTextContent('Shape');
    expect(view.layer().effects[0]!.masks).toHaveLength(1);
    expect(
      view.store.getState().undoStack.map((entry) => editText(entry.label)),
    ).toEqual(['Add effect']);
  });

  it('is a tab of its own, after Effect; the effect’s settings stay on the Effect tab', () => {
    const { mask } = withEffect();
    expect(mask()).toBeUndefined();
    const tabs = within(inspector()).getAllByRole('tab');
    expect(tabs).toEqual([
      inspectorTab('Effect'),
      inspectorTab('Mask'),
      inspectorTab('Timeline'),
    ]);
    expect(inspectorTab('Effect')).toHaveAttribute('aria-selected', 'true');
    expect(field('Brightness (%)')).toBeVisible();
    expect(
      within(inspector()).getByRole('heading', { name: 'Color adjustment' }),
    ).toBeVisible();
    openTab('Mask');
    expect(inspectorTab('Mask')).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.queryByRole('textbox', { name: 'Brightness (%)' }),
    ).toBeNull();
    expect(within(inspector()).queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('says None, and Add mask opens the mask picker: every kind as a card, by family', () => {
    withEffect();
    openTab('Mask');
    expect(panel()).toHaveTextContent('None');
    expect(panel().querySelectorAll('input, [role=combobox]')).toHaveLength(0);
    expect(showMask()).toBeNull();
    const group = within(panel()).getByRole('group', { name: 'Masks' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['+ Mask']);
    fireEvent.click(within(group).getByRole('button', { name: 'Add mask' }));
    const picker = within(maskPicker()!);
    expect(maskPicker()).toHaveTextContent('To Color adjustment');
    expect(picker.getByRole('textbox', { name: 'Search masks' })).toHaveFocus();
    const cards = [...maskPicker()!.querySelectorAll('.card')];
    expect(
      cards.map((card) => card.querySelector('.card-name')!.textContent),
    ).toEqual([
      'Brightness',
      'Color range',
      'Contour',
      'Layer',
      'Movement',
      'Saturation',
      'Bars',
      'Checkerboard',
      'Gradient',
      'Noise',
      'Polygon',
      'Shape',
      'Stripes',
      'Wedge',
    ]);
    expect(
      within(picker.getByRole('navigation', { name: 'Mask families' }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['All14', 'From the picture6', 'Drawn8']);
    const shape = picker.getByRole('button', { name: 'Shape' });
    expect(shape).toHaveTextContent('Drawn');
    expect(shape).toHaveAccessibleDescription('Inside a shape you place');
    expect(
      shape.querySelector<HTMLElement>('.card-art')!.style.background,
    ).toContain('radial-gradient');
  });

  it('adds nothing when the mask picker is closed, and gives Add mask the focus back; a pick gives it to the new mask’s grip', () => {
    const { mask } = withEffect();
    openTab('Mask');
    const addMask = () =>
      within(panel()).getByRole('button', { name: 'Add mask' });
    fireEvent.click(addMask());
    fireEvent.keyDown(maskPicker()!, { key: 'Escape' });
    expect(maskPicker()).toBeNull();
    expect(mask()).toBeUndefined();
    expect(addMask()).toHaveFocus();
    fireEvent.click(addMask());
    const search = within(maskPicker()!).getByRole('textbox', {
      name: 'Search masks',
    });
    fireEvent.change(search, { target: { value: 'stripes' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(maskPicker()).toBeNull();
    expect(mask()?.definitionId).toBe('stripes');
    const grip = within(panel()).getByRole('button', { name: /^Move / });
    expect(grip).toHaveFocus();
    fireEvent.click(addMask());
    expect(grip).not.toHaveFocus();
  });

  it('groups Show mask and Add mask once there is a mask', () => {
    withEffect();
    addKind('Shape');
    const group = within(panel()).getByRole('group', { name: 'Masks' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Show mask', 'Add mask']);
    expect(showMask()).toHaveAttribute('data-tip', 'Show mask');
    expect(showMask()).toHaveTextContent('');
    expect(showMask()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(showMask()!);
    expect(showMask()).toHaveAttribute('aria-pressed', 'true');
  });

  it('lights the icon of its tab while the effect has a mask, named in the tooltip', () => {
    withEffect();
    expect(inspectorTab('Mask')).not.toHaveAttribute('data-tip');
    expect(inspectorTab('Mask')).not.toHaveClass('tab-set');
    addKind('Shape');
    expect(inspectorTab('Mask')).toHaveAttribute('data-tip', 'Masked');
    expect(inspectorTab('Mask')).toHaveClass('tab-set');
    openTab('Effect');
    expect(inspectorTab('Mask')).toHaveClass('tab-set');
    openTab('Mask');
    deleteBlock('Shape mask');
    expect(inspectorTab('Mask')).not.toHaveClass('tab-set');
  });

  it('opens a new effect on Effect; another effect selected keeps the open tab', () => {
    const { effect, layer, session, store } = withEffect();
    addKind('Shape');
    const first = effect().id;
    expect(inspectorTab('Mask')).toHaveAttribute('aria-selected', 'true');
    add('Echo');
    expect(inspectorTab('Effect')).toHaveAttribute('aria-selected', 'true');
    openTab('Mask');
    act(() => {
      session.select({ kind: 'effect', id: first, layerId: layer().id });
    });
    expect(inspectorTab('Mask')).toHaveAttribute('aria-selected', 'true');
    expect(JSON.stringify(store.getState().project)).not.toContain('"tab');
  });

  it('another effect of the same kind selected starts its Preset row over', () => {
    const { layer, session } = renderScene();
    add('Glow');
    add('Glow');
    const [first] = layer().effects;
    const preset = () =>
      within(inspector()).getByRole('combobox', { name: 'Preset' });
    fireEvent.click(preset());
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'Soft Bloom',
      }),
    );
    expect(
      within(inspector()).getByRole('button', { name: 'Apply' }),
    ).toBeInTheDocument();
    act(() => {
      session.select({ kind: 'effect', id: first!.id, layerId: layer().id });
    });
    expect(preset()).toHaveTextContent('Choose a look');
    expect(
      within(inspector()).queryByRole('button', { name: 'Apply' }),
    ).toBeNull();
  });

  it('opens a copy of a masked effect on Effect, its Mask tab lit', () => {
    const { layer } = withEffect();
    addKind('Shape');
    openTab('Effect');
    fireEvent.click(groupAction(inspector(), 'Effect actions', 'Duplicate'));
    expect(layer().effects).toHaveLength(2);
    expect(inspectorTab('Effect')).toHaveAttribute('aria-selected', 'true');
    expect(inspectorTab('Mask')).toHaveClass('tab-set');
    openTab('Mask');
    expect(block('Shape mask')).toBeInTheDocument();
  });

  it('adds a mask of the chosen kind, as one edit, open', () => {
    const { mask, lastEdit, store } = withEffect();
    addKind('Stripes');
    expect(mask()).toMatchObject({
      definitionId: 'stripes',
      way: 'intersect',
      invert: false,
      feather: 0,
      strength: 1,
    });
    expect(lastEdit()).toBe('Add mask');
    expect(kindOf('Stripes mask')).toHaveValue('stripes');
    expect(
      within(block('Stripes mask')).getByRole('checkbox', { name: 'Invert' }),
    ).toBeInTheDocument();
    act(() => {
      store.undo();
    });
    expect(mask()).toBeUndefined();
    expect(panel()).toHaveTextContent('None');
  });

  it('shows what the kind does, its settings in file order, then the shared three', () => {
    withEffect();
    addKind('Stripes');
    expect(panel()).toHaveTextContent('In stripes');
    const controls = [
      field('Stripes'),
      field('Angle (°)'),
      within(panel()).getByRole('checkbox', { name: 'Moving' }),
      within(panel()).getByRole('combobox', { name: 'Edge' }),
      field('Tint'),
      within(panel()).getByRole('checkbox', { name: 'Invert' }),
      field('Feather (%)'),
      field('Strength (%)'),
    ];
    const shown = [
      ...panel().querySelectorAll('input, [role=combobox]'),
    ].filter((control) => controls.includes(control as HTMLElement));
    expect(shown).toEqual(controls);
    expect(field('Stripes')).toHaveValue('8');
    expect(field('Angle (°)')).toHaveValue('90');
    expect(field('Tint')).toHaveValue('#FF8000');
    expect(field('Feather (%)')).toHaveValue('0');
    expect(field('Strength (%)')).toHaveValue('100');
  });

  it('saves each setting of the kind, each as an edit Undo names', () => {
    const { mask, lastEdit } = withEffect();
    addKind('Stripes');
    enter(field('Stripes'), '12');
    expect(mask()!.parameters.count).toBe(12);
    expect(lastEdit()).toBe('Change stripes');
    fireEvent.click(within(panel()).getByRole('checkbox', { name: 'Moving' }));
    expect(mask()!.parameters.moving).toBe(true);
    chooseIn(within(panel()).getByRole('combobox', { name: 'Edge' }), 'hard');
    expect(mask()!.parameters.edge).toBe('hard');
    enter(field('Tint'), '#00ff00');
    expect(mask()!.parameters.tint).toEqual([0, 1, 0]);
    expect(lastEdit()).toBe('Change tint');
  });

  it('refuses a color that is not #RRGGBB and says why', () => {
    const { mask } = withEffect();
    addKind('Stripes');
    enter(field('Tint'), 'green');
    expect(mask()!.parameters.tint).toEqual([1, 0.5, 0]);
    expect(panel()).toHaveTextContent('Enter a color as #RRGGBB.');
  });

  it('saves Invert, Feather, and Strength on the mask', () => {
    const { mask, lastEdit } = withEffect();
    addKind('Shape');
    fireEvent.click(within(panel()).getByRole('checkbox', { name: 'Invert' }));
    expect(mask()!.invert).toBe(true);
    expect(lastEdit()).toBe('Invert mask');
    enter(field('Feather (%)'), '25');
    expect(mask()!.feather).toBe(0.25);
    expect(lastEdit()).toBe('Change mask feather');
    enter(field('Strength (%)'), '50');
    expect(mask()!.strength).toBe(0.5);
    expect(lastEdit()).toBe('Change mask strength');
  });

  it('keeps the shared three and the mask itself when the kind changes', () => {
    const { mask, lastEdit } = withEffect();
    addKind('Shape');
    enter(field('Feather (%)'), '25');
    const { id } = mask()!;
    chooseIn(kindOf('Shape mask'), 'brightness');
    expect(mask()).toMatchObject({
      id,
      definitionId: 'brightness',
      feather: 0.25,
      parameters: { threshold: 0.5, softness: 0.1 },
    });
    expect(lastEdit()).toBe('Change mask');
    expect(field('Threshold (%)')).toHaveValue('50');
  });

  it('the Delete key on a mask’s grip arms its Delete; a second press deletes it', () => {
    const { mask } = withEffect();
    addKind('Shape');
    const grip = () =>
      within(block('Shape mask')).getByRole('button', {
        name: 'Move Shape mask',
      });
    const armed = () =>
      within(block('Shape mask')).queryByRole('button', {
        name: 'Confirm delete',
      });
    fireEvent.keyDown(kindOf('Shape mask'), { key: 'Delete' });
    expect(armed()).toBeNull();
    fireEvent.keyDown(grip(), { key: 'Delete' });
    expect(armed()).toHaveFocus();
    fireEvent.keyDown(armed()!, { key: 'Escape' });
    expect(grip()).toHaveFocus();
    expect(armed()).toBeNull();
    fireEvent.keyDown(grip(), { key: 'Backspace' });
    fireEvent.keyDown(armed()!, { key: 'Backspace' });
    expect(mask()).toBeUndefined();
  });

  describe('after the Delete key removes a mask, the focus', () => {
    const move = (label: string) =>
      within(block(label)).getByRole('button', { name: `Move ${label}` });
    const removeWithKeys = (label: string) => {
      fireEvent.keyDown(move(label), { key: 'Delete' });
      fireEvent.keyDown(
        within(block(label)).getByRole('button', { name: 'Confirm delete' }),
        { key: 'Delete' },
      );
    };

    it('goes to the next mask’s grip', async () => {
      withEffect();
      addKind('Shape');
      addKind('Brightness');
      removeWithKeys('Shape mask');
      await waitFor(() => {
        expect(move('Brightness mask')).toHaveFocus();
      });
    });

    it('goes to the one before, after the last mask', async () => {
      withEffect();
      addKind('Shape');
      addKind('Brightness');
      removeWithKeys('Brightness mask');
      await waitFor(() => {
        expect(move('Shape mask')).toHaveFocus();
      });
    });

    it('goes to Add mask with no mask left', async () => {
      withEffect();
      addKind('Shape');
      removeWithKeys('Shape mask');
      await waitFor(() => {
        expect(
          within(panel()).getByRole('button', { name: 'Add mask' }),
        ).toHaveFocus();
      });
    });

    it('stays where a click put it, when the Delete was not run', async () => {
      withEffect();
      addKind('Shape');
      addKind('Brightness');
      fireEvent.keyDown(move('Shape mask'), { key: 'Delete' });
      const add = within(panel()).getByRole('button', { name: 'Add mask' });
      act(() => {
        add.focus();
      });
      deleteBlock('Shape mask');
      await Promise.resolve();
      expect(add).toHaveFocus();
    });
  });

  it('deletes a mask with two clicks, as one edit', () => {
    const { mask, lastEdit } = withEffect();
    addKind('Shape');
    deleteBlock('Shape mask');
    expect(mask()).toBeUndefined();
    expect(lastEdit()).toBe('Delete mask');
    expect(inspectorTab('Mask')).not.toHaveClass('tab-set');
    expect(
      within(inspector()).queryByRole('checkbox', { name: 'Invert' }),
    ).toBeNull();
  });

  it('gives each number React, Bind, and Timeline buttons; Invert Bind and Timeline; a color none', () => {
    const { mask, layer } = withEffect({ controls: true });
    addKind('Stripes');
    const named = (name: string) =>
      within(panel()).queryByRole('button', { name });
    for (const setting of [
      'Stripes',
      'Angle (°)',
      'Feather (%)',
      'Strength (%)',
    ]) {
      expect(named(`React: ${setting}`)).not.toBeNull();
      expect(named(`Bind: ${setting}`)).not.toBeNull();
      expect(named(`Add ${setting} to the timeline`)).not.toBeNull();
    }
    for (const setting of ['Moving', 'Invert']) {
      expect(named(`React: ${setting}`)).toBeNull();
      expect(named(`Bind: ${setting}`)).not.toBeNull();
      expect(named(`Add ${setting} to the timeline`)).not.toBeNull();
    }
    for (const name of [
      'React: Tint',
      'Bind: Tint',
      'Add Tint to the timeline',
    ]) {
      expect(named(name)).toBeNull();
    }
    fireEvent.click(named('React: Feather (%)')!);
    expect(layer().reactions.map(({ target }) => target)).toEqual([
      { owner: mask()!.id, key: 'feather' },
    ]);
  });
});

describe('several masks', () => {
  const ways = (label: string) =>
    within(block(label)).queryByRole('group', { name: `Way of ${label}` });
  const fold = (label: string) =>
    within(block(label)).getByRole('button', { name: /^(Fold|Unfold) / });
  const listed = (
    effect: () => { masks: { definitionId: string; way: string }[] },
  ) => effect().masks.map((mask) => [mask.definitionId, mask.way]);

  it('adds each at the end with the way Add, open, and folds the others; the first has no way', () => {
    const { effect } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    expect(listed(effect)).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'add'],
    ]);
    expect(ways('Shape mask')).toBeNull();
    expect(
      within(ways('Brightness mask')!).getByRole('button', { name: 'Add' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(fold('Shape mask')).toHaveAttribute('aria-expanded', 'false');
    expect(fold('Brightness mask')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fold('Shape mask'));
    expect(fold('Shape mask')).toHaveAttribute('aria-expanded', 'true');
    expect(fold('Brightness mask')).toHaveAttribute('aria-expanded', 'false');
  });

  it('sets a way, as one edit', () => {
    const { effect, lastEdit } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    fireEvent.click(
      within(ways('Brightness mask')!).getByRole('button', {
        name: 'Subtract',
      }),
    );
    expect(effect().masks[1]!.way).toBe('subtract');
    expect(lastEdit()).toBe('Change mask way');
  });

  it('offers four ways, Exclude last', () => {
    const { effect } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    const group = ways('Brightness mask')!;
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Add', 'Subtract', 'Intersect', 'Exclude']);
    fireEvent.click(within(group).getByRole('button', { name: 'Exclude' }));
    expect(effect().masks[1]!.way).toBe('exclude');
  });

  it('moves a mask with Alt and the arrows on its grip; the one that lands first is the base', () => {
    const { effect, lastEdit } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    const grip = within(block('Brightness mask')).getByRole('button', {
      name: 'Move Brightness mask',
    });
    expect(grip).toHaveAttribute(
      'data-tip',
      'Delete: delete. Alt+Up, Alt+Down: move. Alt+Home, Alt+End: to the top, to the bottom.',
    );
    fireEvent.keyDown(grip, { key: 'ArrowUp', altKey: true });
    expect(listed(effect)).toEqual([
      ['brightness', 'intersect'],
      ['shape', 'add'],
    ]);
    expect(lastEdit()).toBe('Move mask');
  });

  const grip = (label: string) =>
    within(block(label)).getByRole('button', { name: `Move ${label}` });
  const row = (label: string) => block(label).closest('li')!;
  const grab = (label: string) => {
    fireEvent.dragStart(grip(label), {
      dataTransfer: { setDragImage: vi.fn(), effectAllowed: '' },
    });
  };
  const carry = (kind: 'dragOver' | 'drop', label: string, below: boolean) => {
    const event = createEvent[kind](row(label), {
      dataTransfer: { dropEffect: '' },
    });
    overHalf(event, below ? 'lower' : 'upper');
    fireEvent(row(label), event);
  };

  it('drags a mask by its grip to where the line shows, as one edit', () => {
    const { effect, lastEdit } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    grab('Shape mask');
    carry('dragOver', 'Brightness mask', true);
    expect(row('Brightness mask')).toHaveClass('drop-after');
    carry('drop', 'Brightness mask', true);
    expect(listed(effect)).toEqual([
      ['brightness', 'intersect'],
      ['shape', 'add'],
    ]);
    expect(lastEdit()).toBe('Move mask');
    grab('Shape mask');
    carry('dragOver', 'Brightness mask', false);
    carry('drop', 'Brightness mask', false);
    expect(listed(effect)).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'add'],
    ]);
  });

  it('leaves a mask dropped where it is, and one that changed during the drag', () => {
    const { effect, store } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    const edits = () => store.getState().undoStack.length;
    const before = edits();
    grab('Shape mask');
    carry('dragOver', 'Brightness mask', false);
    carry('drop', 'Brightness mask', false);
    grab('Brightness mask');
    carry('dragOver', 'Brightness mask', true);
    carry('drop', 'Brightness mask', true);
    expect(edits()).toBe(before);
    grab('Brightness mask');
    act(() => {
      store.commit(setMaskWay(effect().masks[1]!.id, 'subtract'));
    });
    carry('dragOver', 'Shape mask', false);
    expect(row('Shape mask')).not.toHaveClass('drop-before');
    carry('drop', 'Shape mask', false);
    expect(listed(effect)).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'subtract'],
    ]);
    grab('Brightness mask');
    act(() => {
      store.commit(setMaskWay(effect().masks[1]!.id, 'add'));
    });
    carry('dragOver', 'Shape mask', true);
    carry('drop', 'Shape mask', true);
    expect(listed(effect)).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'add'],
    ]);
  });

  it('leaves a mask in place without Alt, on another key, or with no room that way', () => {
    const { effect, store } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    const before = store.getState().undoStack.length;
    fireEvent.keyDown(grip('Brightness mask'), { key: 'ArrowUp' });
    fireEvent.keyDown(grip('Brightness mask'), { key: 'a', altKey: true });
    fireEvent.keyDown(grip('Brightness mask'), {
      key: 'ArrowDown',
      altKey: true,
    });
    fireEvent.keyDown(grip('Brightness mask'), { key: 'End', altKey: true });
    fireEvent.keyDown(grip('Shape mask'), { key: 'ArrowUp', altKey: true });
    expect(store.getState().undoStack).toHaveLength(before);
    expect(listed(effect)).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'add'],
    ]);
  });

  it('moves a mask last with Alt+End, and first with Alt+Home', () => {
    const { effect } = withEffect();
    addKind('Shape');
    addKind('Brightness');
    fireEvent.keyDown(grip('Shape mask'), { key: 'End', altKey: true });
    expect(listed(effect).map(([kind]) => kind)).toEqual([
      'brightness',
      'shape',
    ]);
    fireEvent.keyDown(grip('Shape mask'), { key: 'Home', altKey: true });
    expect(listed(effect).map(([kind]) => kind)).toEqual([
      'shape',
      'brightness',
    ]);
  });

  it('opens the first mask when the tab opens again', () => {
    withEffect();
    addKind('Shape');
    addKind('Brightness');
    openTab('Effect');
    openTab('Mask');
    expect(fold('Shape mask')).toHaveAttribute('aria-expanded', 'true');
    expect(fold('Brightness mask')).toHaveAttribute('aria-expanded', 'false');
    expect(maskPicker()).toBeNull();
  });

  it('folds the open mask on a press of its fold button', () => {
    withEffect();
    addKind('Shape');
    expect(fold('Shape mask')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fold('Shape mask'));
    expect(fold('Shape mask')).toHaveAttribute('aria-expanded', 'false');
  });

  it('names a second mask of one kind with a number', () => {
    withEffect();
    addKind('Shape');
    addKind('Shape');
    expect(block('Shape mask')).toBeInTheDocument();
    expect(block('Shape mask 2')).toBeInTheDocument();
  });
});

describe('a Layer mask', () => {
  function withLayerMask() {
    const view = withEffect();
    const sceneId = view.store.getState().project.scenes[0]!.id;
    const other = testId(102) as LayerId;
    act(() => {
      view.store.commit(
        addLayer(
          sceneId,
          other,
          newGeneratedSource('generated.solid-color', testId(502) as SourceId),
        ),
      );
      view.session.select({
        kind: 'effect',
        id: view.effect().id,
        layerId: view.layer().id,
      });
    });
    addKind('Layer');
    const layerList = () =>
      within(block('Layer mask')).getByRole('combobox', { name: 'Layer' });
    const layerName = (id: LayerId) =>
      view.store
        .getState()
        .project.scenes[0]!.layers.find((entry) => entry.id === id)!.name;
    return { ...view, other, layerList, layerName };
  }

  it('reads a layer chosen among the others; with none, it says it is left out', () => {
    const { mask, lastEdit, other, layerList, layerName } = withLayerMask();
    expect(mask()?.second).toBeUndefined();
    expect(
      within(block('Layer mask')).getByRole('img', {
        name: 'No layer chosen: the mask is left out.',
      }),
    ).toBeInTheDocument();
    fireEvent.click(layerList());
    const name = layerName(other);
    const names = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map((line) => line.textContent);
    expect(names).toEqual(['None', name]);
    fireEvent.click(screen.getByRole('option', { name }));
    expect(mask()?.second).toBe(other);
    expect(lastEdit()).toBe('Choose mask layer');
    expect(within(block('Layer mask')).queryByRole('img')).toBeNull();
  });

  it('shows Threshold and Softness only while Black and white is on', () => {
    const { mask } = withLayerMask();
    expect(
      within(panel()).queryByRole('textbox', { name: 'Threshold (%)' }),
    ).toBeNull();
    fireEvent.click(
      within(panel()).getByRole('checkbox', { name: 'Black and white' }),
    );
    expect(mask()?.parameters['black-white']).toBe(true);
    expect(field('Threshold (%)')).toHaveValue('50');
    expect(field('Softness (%)')).toHaveValue('10');
  });
});

describe('the Mask tab of a layer', () => {
  it('comes after Source; its masks cut the layer, and its line in the list says so', () => {
    const { layer, session, calls } = withEffect();
    act(() => {
      session.select({ kind: 'layer', id: layer().id });
    });
    expect(
      within(inspector())
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Layer', 'Source', 'Mask', 'Timeline']);
    expect(inspectorTab('Mask')).not.toHaveClass('tab-set');
    addKind('Shape');
    expect(layer().masks.map((mask) => mask.definitionId)).toEqual(['shape']);
    expect(inspectorTab('Mask')).toHaveClass('tab-set');
    expect(
      within(hierarchy()).getByRole('button', {
        name: 'Masked: open the Mask tab of Layer 1',
      }),
    ).toBeInTheDocument();
    fireEvent.click(showMask()!);
    expect(calls.masks).toEqual([layer().id]);
  });
});

describe('a binding on a mask setting', () => {
  it('is named with its effect and its kind, and leads to the effect', () => {
    const { mask, effect, layer, store } = withEffect();
    addKind('Shape');
    const { project } = store.getState();
    const feather = {
      kind: 'setting' as const,
      owner: mask()!.id,
      key: 'feather',
    };
    const invert = {
      kind: 'switch' as const,
      owner: mask()!.id,
      key: 'invert',
    };
    expect(targetText(project, feather)).toBe(
      'Layer 1 › Color adjustment · Shape mask › Feather (%)',
    );
    expect(targetText(project, invert)).toBe(
      'Layer 1 › Color adjustment · Shape mask › Invert',
    );
    expect(
      targetText(project, {
        kind: 'setting',
        owner: effect().id,
        key: 'brightness',
      }),
    ).toBe('Layer 1 › Brightness (%)');
    const selection = {
      kind: 'effect',
      id: effect().id,
      layerId: layer().id,
      tab: 'mask',
    };
    expect(selectionOf(project, feather)).toEqual(selection);
    expect(selectionOf(project, invert)).toEqual(selection);
  });
});

function bindMask(
  { store, mask }: ReturnType<typeof withEffect>,
  key: string,
): BindingTarget {
  const spec = allTargets(store.getState().project).find(
    (entry) => targetKey(entry.target) === `${mask()!.id}/${key}`,
  )!;
  act(() => {
    store.commit(
      addBinding(
        newBinding({
          id: '00000000-0000-4000-8000-000000000091' as BindingId,
          controller: KEYBOARD,
          control: { type: 'key', code: 'KeyZ' },
          spec,
        }),
      ),
    );
  });
  return spec.target;
}

describe('a binding on a setting of the mask kind', () => {
  it('goes, after asking, when the kind changes or the mask goes', () => {
    const view = withEffect({ controls: true });
    const { mask, store } = view;
    addKind('Shape');
    fireEvent.click(
      within(panel()).getByRole('button', { name: 'Bind: Width (%)' }),
    );
    expect(
      within(panel()).getByRole('group', {
        name: 'Bind: Layer 1 › Color adjustment · Shape mask › Width (%)',
      }),
    ).toBeInTheDocument();
    const target = bindMask(view, 'width');
    const named = () => targetText(store.getState().project, target);
    expect(named()).toBe('Layer 1 › Color adjustment · Shape mask › Width (%)');
    const bindings = () => store.getState().project.bindings;
    chooseIn(kindOf('Shape mask'), 'brightness');
    expect(mask()!.definitionId).toBe('shape');
    expect(
      screen.getByRole('dialog', { name: 'Change the mask’s kind?' }),
    ).toHaveTextContent('Also removes 1 binding:');
    answer('Change the mask’s kind?', 'Change kind');
    expect(mask()!.definitionId).toBe('brightness');
    expect(parseProject(store.getState().project).ok).toBe(true);
    expect(bindings()).toEqual([]);
    act(() => {
      store.undo();
    });
    expect(bindings()).toHaveLength(1);
    expect(named()).toBe('Layer 1 › Color adjustment · Shape mask › Width (%)');
    const remove = () =>
      within(block('Shape mask')).getByRole('button', {
        name: 'Delete Shape mask',
      });
    fireEvent.click(remove());
    answer('Delete Shape mask?', 'Cancel');
    expect(mask()!.definitionId).toBe('shape');
    fireEvent.click(remove());
    answer('Delete Shape mask?', 'Delete mask');
    expect(mask()).toBeUndefined();
    expect(parseProject(store.getState().project).ok).toBe(true);
    expect(bindings()).toEqual([]);
  });
});

describe('deleting an effect whose mask a binding uses', () => {
  it('asks first, and takes the binding along', () => {
    const view = withEffect({ controls: true });
    const { effect, store } = view;
    addKind('Shape');
    bindMask(view, 'feather');
    openTab('Effect');
    const remove = groupAction(inspector(), 'Effect actions', 'Delete');
    expect(remove).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(remove);
    expect(effect().masks).toHaveLength(1);
    answer('Delete Color adjustment?', 'Delete');
    expect(store.getState().project.scenes[0]!.layers[0]!.effects).toEqual([]);
    expect(store.getState().project.bindings).toEqual([]);
  });
});

describe('the Bind sign of a mask’s binding in the layers list', () => {
  const sign = (name: string) =>
    within(hierarchy()).queryByRole('button', { name: `Bindings of ${name}` });

  it('shows on its effect’s row, as a mask has no row of its own', () => {
    const view = withEffect({ controls: true });
    addKind('Shape');
    expect(sign('Color adjustment')).toBeNull();
    bindMask(view, 'width');
    expect(sign('Color adjustment')).not.toBeNull();
    expect(sign('Layer 1')).toBeNull();
  });

  it('shows on its layer’s line for a mask of the layer', () => {
    const view = withEffect({ controls: true });
    act(() => {
      view.session.select({ kind: 'layer', id: view.layer().id });
    });
    addKind('Shape');
    expect(sign('Layer 1')).toBeNull();
    bindMask({ ...view, mask: () => view.layer().masks[0] }, 'width');
    expect(sign('Layer 1')).not.toBeNull();
    expect(sign('Color adjustment')).toBeNull();
  });
});

describe('a masked effect in the layers list', () => {
  it('has the mask sign at its end, said "masked", while it has a mask', () => {
    withEffect();
    const row = (name: string) =>
      within(hierarchy()).queryByRole('button', { name });
    expect(row('Color adjustment')).not.toBeNull();
    expect(queryByTip(hierarchy(), 'Masked')).toBeNull();
    addKind('Shape');
    const masked = row('Color adjustment, masked');
    expect(masked).not.toBeNull();
    expect(row('Color adjustment')).toBeNull();
    const mark = byTip(hierarchy(), 'Masked');
    expect(mark).toHaveAccessibleName(
      'Masked: open the Mask tab of Color adjustment',
    );
    expect(masked).not.toContainElement(mark);
    expect(masked?.parentElement).toContainElement(mark);
    expect(mark.querySelector('svg')).not.toBeNull();
    expect(masked?.querySelector('.row-name')).toHaveTextContent(
      /^Color adjustment$/,
    );
    expect(row('Bypass Color adjustment')).not.toBeNull();
    deleteBlock('Shape mask');
    expect(row('Color adjustment')).not.toBeNull();
    expect(queryByTip(hierarchy(), 'Masked')).toBeNull();
  });

  it('opens the Mask tab of its effect on a press of the mask sign, selecting it', () => {
    const { effect, layer, session } = withEffect();
    addKind('Shape');
    const first = effect().id;
    add('Echo');
    expect(session.getState().selection?.id).not.toBe(first);
    fireEvent.click(byTip(hierarchy(), 'Masked'));
    expect(session.getState().selection).toEqual({
      kind: 'effect',
      id: first,
      layerId: layer().id,
    });
    expect(inspectorTab('Mask')).toHaveAttribute('aria-selected', 'true');
    openTab('Effect');
    fireEvent.click(byTip(hierarchy(), 'Masked'));
    expect(inspectorTab('Mask')).toHaveAttribute('aria-selected', 'true');
  });

  it('has an icon in front of every row: layer (its source’s), effect', () => {
    withEffect();
    const rows = [...hierarchy().querySelectorAll('.tree-row .row')];
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const each of rows) {
      expect(each.firstElementChild?.tagName).toBe('svg');
      expect(each.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    }
  });
});

describe('Show mask', () => {
  it('is offered only for a selected effect that has a mask', () => {
    const { session, layer } = withEffect();
    expect(showMask()).toBeNull();
    addKind('Shape');
    expect(showMask()).toHaveAttribute('aria-pressed', 'false');
    expect(panel()).toContainElement(showMask());
    act(() => {
      session.select({ kind: 'layer', id: layer().id });
    });
    expect(showMask()).toBeNull();
  });

  it('asks the renderer for the mask, then for the picture again', () => {
    const { effect, calls } = withEffect();
    addKind('Shape');
    expect(calls.masks).toEqual([]);
    fireEvent.click(showMask()!);
    expect(showMask()).toHaveAttribute('aria-pressed', 'true');
    expect(calls.masks).toEqual([effect().id]);
    fireEvent.click(showMask()!);
    expect(showMask()).toHaveAttribute('aria-pressed', 'false');
    expect(calls.masks).toEqual([effect().id, undefined]);
  });

  it('never enters the project or Undo', () => {
    const { store } = withEffect();
    addKind('Shape');
    const { project, undoStack } = store.getState();
    fireEvent.click(showMask()!);
    expect(store.getState().project).toBe(project);
    expect(store.getState().undoStack).toBe(undoStack);
  });

  it('goes off when another effect is selected, and stays off coming back', () => {
    const { effect, calls, session, layer } = withEffect();
    addKind('Shape');
    fireEvent.click(showMask()!);
    add('Echo');
    expect(calls.masks).toEqual([effect().id, undefined]);
    expect(showMask()).toBeNull();
    act(() => {
      session.select({ kind: 'effect', id: effect().id, layerId: layer().id });
    });
    openTab('Mask');
    expect(showMask()).toHaveAttribute('aria-pressed', 'false');
    expect(calls.masks).toEqual([effect().id, undefined]);
  });

  it('goes off when the mask is removed, and stays off with a new one', () => {
    const { effect, calls } = withEffect();
    addKind('Shape');
    fireEvent.click(showMask()!);
    deleteBlock('Shape mask');
    expect(calls.masks).toEqual([effect().id, undefined]);
    addKind('Brightness');
    expect(showMask()).toHaveAttribute('aria-pressed', 'false');
    expect(calls.masks).toEqual([effect().id, undefined]);
  });

  it('goes off when the Timeline tab opens', () => {
    const { effect, calls, session } = withEffect();
    addKind('Shape');
    fireEvent.click(showMask()!);
    fireEvent.click(showMask()!);
    fireEvent.click(showMask()!);
    act(() => {
      session.openTab('timeline');
    });
    expect(calls.masks).toEqual([
      effect().id,
      undefined,
      effect().id,
      undefined,
    ]);
  });
});
