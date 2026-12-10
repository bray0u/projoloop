import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresetsApi } from '../../domain/bridge';
import { setMaskInvert } from '../../domain/mask-edits';
import type { MaskPreset } from '../../domain/presets';
import { trialProject } from '../../domain/trial';
import { openTab, renderScene } from '../test-kit';
import { presetWords } from './preset-words';
import { createPresetsServices } from './presets-store';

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

const SHAPE_START = {
  shape: 'ellipse',
  'center-x': 0.5,
  'center-y': 0.5,
  width: 0.5,
  height: 0.5,
  rotation: 0,
};

const oval: MaskPreset = {
  mask: 'shape',
  name: 'Oval',
  values: { ...SHAPE_START, width: 0.8 },
  shared: { invert: true, feather: 0.2, strength: 0.6 },
  mine: true,
};

const look = { values: oval.values, shared: oval.shared };

describe('presetWords of a mask preset', () => {
  it('says the kind’s settings, then the shared ones, that differ from the start', () => {
    expect(presetWords(oval)).toBe(
      'Width 80%, Invert On, Feather 20%, Strength 60%',
    );
    expect(
      presetWords({
        mask: 'shape',
        values: SHAPE_START,
        shared: { invert: false, feather: 0, strength: 1 },
      }),
    ).toBe('Its starting values');
  });
});

describe('the presets store with a mask kind’s presets', () => {
  it('saves and deletes one by its kind, through main', async () => {
    const api = {
      myPresets: vi.fn(() => Promise.resolve([])),
      savePreset: vi.fn(() => Promise.resolve()),
      renamePreset: vi.fn(() => Promise.resolve()),
      deletePreset: vi.fn(() => Promise.resolve()),
      myShaderPresets: vi.fn(() => Promise.resolve([])),
      saveShaderPreset: vi.fn(() => Promise.resolve()),
      renameShaderPreset: vi.fn(() => Promise.resolve()),
      deleteShaderPreset: vi.fn(() => Promise.resolve()),
      shaderStills: vi.fn(() => Promise.resolve([])),
      showPresets: vi.fn(() => Promise.resolve(true)),
      saveShowPresets: vi.fn(() => Promise.resolve()),
    } satisfies PresetsApi;
    const services = createPresetsServices(api);
    services.save(oval);
    services.save({ ...oval, mask: 'gradient' });
    const mine = () => services.all.getState().filter((preset) => preset.mine);
    expect(mine()).toEqual([oval, { ...oval, mask: 'gradient' }]);
    services.remove('shape', 'OVAL');
    expect(mine()).toEqual([{ ...oval, mask: 'gradient' }]);
    await vi.waitFor(() => {
      expect(api.deletePreset).toHaveBeenCalledWith('shape', 'OVAL');
    });
    expect(api.savePreset).toHaveBeenCalledWith({
      mask: 'shape',
      version: 1,
      name: 'Oval',
      ...look,
    });
  });
});

function setup(shown = true) {
  const services = createPresetsServices();
  services.save(oval);
  services.shown.save(shown);
  const view = renderScene({ select: 'layer', presets: services });
  openTab('Mask');
  return { ...view, services };
}

const panel = () => screen.getByRole('tabpanel', { name: 'Mask' });
const masks = (view: ReturnType<typeof setup>) => view.layer().masks;

describe('Add mask’s presets', () => {
  const open = () => {
    fireEvent.click(within(panel()).getByRole('button', { name: 'Add mask' }));
    return screen.getByRole('dialog', { name: 'Add mask' });
  };
  const slab = (name: string) => screen.queryByRole('group', { name });

  it('lists the user’s presets under their kind’s card, and adds the mask from one in one step', () => {
    const view = setup();
    open();
    const button = within(slab('Your presets of Shape')!).getByRole('button');
    expect(button).toHaveAccessibleName('Oval');
    expect(button).toHaveAttribute('data-tip', 'Mine');
    expect(slab('Your presets of Gradient')).toBeNull();
    const before = view.store.getState().revision;
    fireEvent.click(button);
    expect(masks(view)[0]).toMatchObject({
      definitionId: 'shape',
      way: 'intersect',
      parameters: oval.values,
      ...oval.shared,
    });
    expect(view.store.getState().revision).toBe(before + 1);
    expect(screen.queryByRole('dialog', { name: 'Add mask' })).toBeNull();
  });

  it('shows a pointed preset in the preview, named, with its values', () => {
    const view = setup();
    open();
    fireEvent.mouseEnter(
      within(slab('Your presets of Shape')!).getByRole('button'),
    );
    const edit = view.session.getState().trial?.edit;
    const tried = edit && trialProject(view.store.getState().project, edit);
    expect(tried?.scenes[0]?.layers[0]?.masks[0]).toMatchObject({
      parameters: oval.values,
      ...oval.shared,
    });
    const pane = screen.getByRole('region', { name: 'Preview' });
    expect(within(pane).getByText('Oval')).toBeInTheDocument();
    expect(within(pane).getByText(presetWords(oval))).toBeInTheDocument();
  });

  it('shares Add effect’s Show presets; a search still finds one by name', () => {
    const view = setup();
    const picker = open();
    const toggle = within(picker).getByRole('button', { name: 'Show presets' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(view.services.shown.getState()).toBe(false);
    expect(slab('Your presets of Shape')).toBeNull();
    fireEvent.change(within(picker).getByRole('textbox', { name: /^Search/ }), {
      target: { value: 'oval' },
    });
    expect(within(picker).getByRole('button', { name: 'Shape' })).toBeVisible();
    expect(slab('Your presets of Shape')).not.toBeNull();
  });
});

describe('the Preset row of a mask', () => {
  const withShape = () => {
    const view = setup();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Add mask' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add mask' })).getByRole(
        'button',
        { name: 'Shape' },
      ),
    );
    const block = () =>
      within(panel()).getByRole('group', { name: 'Shape mask' });
    const box = () => within(block()).getByRole('combobox', { name: 'Preset' });
    return { ...view, block, box };
  };
  const button = (name: string) => screen.getByRole('button', { name });

  it('is the first row of an open mask, above its about line', () => {
    const { block, box } = withShape();
    const about = within(block()).getByText('Inside a shape you place');
    expect(
      box().compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('applies the chosen preset in one step; the mask’s way stays', () => {
    const view = withShape();
    fireEvent.click(view.box());
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'Oval',
      }),
    );
    const before = view.store.getState().revision;
    fireEvent.click(button('Apply'));
    expect(masks(view)[0]).toMatchObject({
      way: 'intersect',
      parameters: oval.values,
      ...oval.shared,
    });
    expect(view.store.getState().revision).toBe(before + 1);
  });

  it('saves the kind’s values and shared settings under the kind’s name and a number', () => {
    const view = withShape();
    view.store.commit(setMaskInvert(masks(view)[0]!.id, true));
    fireEvent.click(button('Save as preset'));
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('Shape 1');
    fireEvent.click(button('Save'));
    expect(view.services.all.getState()).toContainEqual({
      mask: 'shape',
      name: 'Shape 1',
      values: SHAPE_START,
      shared: { invert: true, feather: 0, strength: 1 },
      mine: true,
    });
  });

  it('says a taken name with the kind’s name', () => {
    withShape();
    fireEvent.click(button('Save as preset'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'oval' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'You have a Shape preset named so: Replace, or type another name.',
    );
  });
});
