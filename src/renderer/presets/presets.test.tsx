import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresetsApi } from '../../domain/bridge';
import type { Edit } from '../../domain/edits';
import { addEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { trialProject } from '../../domain/trial';
import { BUILT_IN_PRESETS } from '../../domain/built-in-presets';
import type { Preset } from '../../domain/presets';
import { createSessionStore } from '../app/session-store';
import { EffectPicker } from '../scene/inspector/EffectPicker';
import { TrialPreviewProvider } from '../scene/trial-preview';
import { Dialog } from '../ui/Dialog';
import { newName } from './preset-names';
import { presetWords } from './preset-words';
import { PresetRow } from './PresetRow';
import { listedPresets } from './PresetSlabs';
import { createPresetsServices, PresetsProvider } from './presets-store';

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

const builtIn = (name: string) =>
  BUILT_IN_PRESETS.find((preset) => preset.name === name)!;
const warm: Preset = {
  effect: 'distort.glow',
  name: 'Warm Bloom',
  values: { ...builtIn('Soft Bloom').values, intensity: 2 },
  mine: true,
};

describe('newName', () => {
  it('is the effect’s name and the first number free, in any case', () => {
    const named = (name: string): Preset => ({ ...warm, name });
    expect(newName('Glow', [])).toBe('Glow 1');
    expect(newName('Glow', [named('glow 1')])).toBe('Glow 2');
    expect(newName('Glow', [named('Glow 2'), named('Glow 1')])).toBe('Glow 3');
    expect(newName('Glow', [{ ...named('Glow 1'), mine: false }])).toBe(
      'Glow 1',
    );
  });
});

describe('presetWords', () => {
  it('says the settings a preset changes, in the effect’s words and units', () => {
    expect(presetWords(builtIn('Center Zoom'))).toBe('Scale 120%, Edge Clamp');
    expect(presetWords(builtIn('Quarter Turn'))).toBe('Rotation 90°');
    expect(presetWords(builtIn('Mirrored Grid'))).toBe(
      'Across 4, Down 4, Flip every other tile On',
    );
    expect(presetWords(builtIn('Horizontal Reflection'))).toBe(
      'Its starting values',
    );
    expect(presetWords({ effect: 'gone', values: { x: 1 } })).toBe(
      'Its starting values',
    );
    expect(
      presetWords({ effect: 'transform.transform', values: { edge: 'odd' } }),
    ).toBe('Edge odd');
  });

  it('says a color in hex, and leaves out a color at its start', () => {
    expect(presetWords(builtIn('Blue Screen'))).toBe(
      'Key color #0000FF, Softness 15%',
    );
    expect(presetWords(builtIn('Green Screen'))).toBe('Softness 15%');
  });
});

describe('listedPresets', () => {
  const glow = [builtIn('Soft Bloom'), builtIn('Bright Glow')];
  it('lists every preset while shown; while hidden, only those a search names', () => {
    expect(listedPresets(glow, true, '')).toEqual(glow);
    expect(listedPresets(glow, false, '')).toEqual([]);
    expect(listedPresets(glow, false, 'glow')).toEqual([
      builtIn('Bright Glow'),
    ]);
    expect(listedPresets(glow, false, 'bloom soft')).toEqual([
      builtIn('Soft Bloom'),
    ]);
  });
});

function fakeApi(mine: unknown[] = []) {
  return {
    myPresets: vi.fn(() => Promise.resolve(mine)),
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
}

describe('createPresetsServices', () => {
  it('lists the built-in presets, then the user’s that main read and that check out', async () => {
    const api = fakeApi([
      {
        effect: 'distort.glow',
        version: 1,
        name: 'Warm Bloom',
        values: warm.values,
      },
      {
        effect: 'distort.glow',
        version: 1,
        name: 'Bad',
        values: { radius: 9 },
      },
    ]);
    const services = createPresetsServices(api);
    expect(services.all.getState()).toBe(BUILT_IN_PRESETS);
    await vi.waitFor(() => {
      expect(services.all.getState().at(-1)).toEqual(warm);
    });
    expect(services.all.getState()).toHaveLength(BUILT_IN_PRESETS.length + 1);
  });

  it('saves, renames and deletes the user’s presets at once, then through main, in order', async () => {
    const api = fakeApi();
    const services = createPresetsServices(api);
    services.save(warm);
    services.save({
      ...warm,
      name: 'WARM BLOOM',
      values: { ...warm.values, intensity: 3 },
    });
    const mine = () => services.all.getState().filter((preset) => preset.mine);
    expect(mine().map(({ name }) => name)).toEqual(['WARM BLOOM']);
    services.rename({ ...mine()[0]!, name: 'Hot Bloom' }, 'WARM BLOOM');
    expect(mine().map(({ name }) => name)).toEqual(['Hot Bloom']);
    services.remove('distort.glow', 'hot bloom');
    expect(mine()).toEqual([]);
    await vi.waitFor(() => {
      expect(api.deletePreset).toHaveBeenCalledWith(
        'distort.glow',
        'hot bloom',
      );
    });
    expect(api.savePreset).toHaveBeenCalledTimes(2);
    expect(api.renamePreset).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Hot Bloom' }),
      'WARM BLOOM',
    );
    services.remove('distort.glow', 'Soft Bloom');
    expect(services.all.getState()).toContain(builtIn('Soft Bloom'));
  });

  it('keeps a rename or a delete made before main answers', async () => {
    const answers: ((files: unknown[]) => void)[] = [];
    const late = () => ({
      ...fakeApi(),
      myPresets: () =>
        new Promise<unknown[]>((resolve) => {
          answers.push(resolve);
        }),
    });
    const file = {
      effect: 'distort.glow',
      version: 1,
      name: 'Warm Bloom',
      values: warm.values,
    };
    const renamed = createPresetsServices(late());
    renamed.rename({ ...warm, name: 'Hot Bloom' }, 'Warm Bloom');
    const removed = createPresetsServices(late());
    removed.remove('distort.glow', 'Warm Bloom');
    for (const answer of answers) answer([file]);
    await Promise.resolve();
    const mine = (services: typeof renamed) =>
      services.all
        .getState()
        .filter((preset) => preset.mine)
        .map((preset) => preset.name);
    expect(mine(renamed)).toEqual(['Hot Bloom']);
    expect(mine(removed)).toEqual([]);
  });

  it('keeps the user’s changes when main answers late', async () => {
    let answer: (files: unknown[]) => void = () => undefined;
    const api = {
      ...fakeApi(),
      myPresets: () =>
        new Promise<unknown[]>((resolve) => {
          answer = resolve;
        }),
    };
    const services = createPresetsServices(api);
    services.save(warm);
    answer([]);
    await Promise.resolve();
    expect(services.all.getState()).toContainEqual(warm);
  });
});

describe('Add effect’s presets', () => {
  function setup(shown = true) {
    const services = createPresetsServices();
    services.save(warm);
    services.shown.save(shown);
    const onChoose = vi.fn();
    const trialOf = vi.fn<
      (effect: string, values?: Record<string, unknown>) => Edit
    >(() => ({ label: 'effect.add', change: () => undefined }));
    const session = createSessionStore();
    render(
      <PresetsProvider value={services}>
        <TrialPreviewProvider
          value={{
            client: { attach: () => ({ resize: vi.fn(), release: vi.fn() }) },
            session,
            extent: { width: 1920, height: 1080 },
          }}
        >
          <EffectPicker
            layer={{ name: 'Layer 1', effects: [] }}
            extent={{ width: 1920, height: 1080 }}
            trialOf={trialOf}
            onChoose={onChoose}
            onCancel={vi.fn()}
          />
        </TrialPreviewProvider>
      </PresetsProvider>,
    );
    return { services, onChoose, trialOf };
  }
  const slab = (name: string) => screen.queryByRole('group', { name });
  const search = () => screen.getByRole('textbox', { name: 'Search effects' });

  it('lists each effect’s presets under its card, the user’s in a slab of their own', () => {
    setup();
    const glow = slab('Presets of Glow')!;
    expect(
      within(glow)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Soft Bloom', 'Bright Glow']);
    const mine = within(slab('Your presets of Glow')!).getByRole('button');
    expect(mine).toHaveAccessibleName('Warm Bloom');
    expect(mine).toHaveAttribute('data-tip', 'Mine');
    expect(slab('Presets of Strobe')).toBeNull();
  });

  it('adds the effect with the preset’s values on a click', () => {
    const { onChoose } = setup();
    fireEvent.click(
      within(slab('Presets of Glow')!).getByRole('button', {
        name: 'Bright Glow',
      }),
    );
    expect(onChoose).toHaveBeenCalledWith(
      'distort.glow',
      builtIn('Bright Glow').values,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Blur' }));
    expect(onChoose).toHaveBeenLastCalledWith('distort.blur', undefined);
  });

  it('shows a pointed preset in the preview, named, with its values', () => {
    const { trialOf } = setup();
    fireEvent.mouseEnter(
      within(slab('Presets of Glow')!).getByRole('button', {
        name: 'Soft Bloom',
      }),
    );
    expect(trialOf).toHaveBeenLastCalledWith(
      'distort.glow',
      builtIn('Soft Bloom').values,
    );
    const pane = screen.getByRole('region', { name: 'Preview' });
    expect(within(pane).getByText('Soft Bloom')).toBeInTheDocument();
    expect(
      within(pane).getByText(
        'Threshold 70%, Softness 25%, Radius 6%, Intensity 35%',
      ),
    ).toBeInTheDocument();
  });

  it('Show presets hides them, remembered; a search still finds one by name', () => {
    const { services } = setup();
    const toggle = screen.getByRole('button', { name: 'Show presets' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(services.shown.getState()).toBe(false);
    expect(slab('Presets of Glow')).toBeNull();
    fireEvent.change(search(), { target: { value: 'bloom' } });
    expect(screen.getByRole('button', { name: 'Glow' })).toBeInTheDocument();
    expect(
      within(slab('Presets of Glow')!)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Soft Bloom']);
    expect(slab('Your presets of Glow')).not.toBeNull();
  });

  it('has one slab for an effect with presets of one kind', () => {
    setup(false);
    fireEvent.change(search(), { target: { value: 'strong' } });
    expect(
      within(slab('Presets of Blur')!).getByRole('button', {
        name: 'Strong Blur',
      }),
    ).toBeInTheDocument();
    expect(slab('Your presets of Blur')).toBeNull();
    fireEvent.change(search(), { target: { value: 'warm' } });
    expect(slab('Your presets of Glow')).not.toBeNull();
    expect(slab('Presets of Glow')).toBeNull();
  });

  it('starts with Show presets off when this computer says so', () => {
    setup(false);
    expect(
      screen.getByRole('button', { name: 'Show presets' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(slab('Presets of Glow')).toBeNull();
  });
});

describe('the Inspector’s Preset row', () => {
  const GLOW = '00000000-0000-4000-8000-0000000000dd' as EffectId;
  function setup(closeDialog?: () => void) {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    store.commit(addEffect(layer.id, 'distort.glow', GLOW));
    const effect = () =>
      store.getState().project.scenes[0]!.layers[0]!.effects[0]!;
    const services = createPresetsServices();
    services.save(warm);
    const session = createSessionStore();
    render(
      <PresetsProvider value={services}>
        <TrialPreviewProvider
          value={{
            client: { attach: () => ({ resize: vi.fn(), release: vi.fn() }) },
            session,
            extent: { width: 1920, height: 1080 },
          }}
        >
          {closeDialog ? (
            <Dialog title="Glow" className="outer" onClose={closeDialog}>
              <PresetRow effect={effect()} store={store} />
            </Dialog>
          ) : (
            <PresetRow effect={effect()} store={store} />
          )}
        </TrialPreviewProvider>
      </PresetsProvider>,
    );
    const trial = () => session.getState().trial;
    const shown = () => {
      const edit = trial()?.edit;
      const tried = edit && trialProject(store.getState().project, edit);
      return tried?.scenes[0]?.layers[0]?.effects[0]?.parameters;
    };
    const choose = (name: string) => {
      fireEvent.click(screen.getByRole('combobox', { name: 'Preset' }));
      fireEvent.click(
        within(screen.getByRole('listbox')).getByRole('option', { name }),
      );
    };
    return { store, services, effect, trial, shown, choose };
  }
  const button = (name: string) => screen.getByRole('button', { name });
  const box = () => screen.getByRole('combobox', { name: 'Preset' });

  it('starts with nothing chosen, and lists the built-in presets, then the user’s apart', () => {
    const { trial, shown } = setup();
    expect(box()).toHaveTextContent('Choose a look');
    expect(trial()).toBeUndefined();
    fireEvent.click(box());
    expect(shown()).toEqual(builtIn('Soft Bloom').values);
    const lines = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(lines.map((line) => line.textContent)).toEqual([
      'Choose a look',
      'Soft Bloom',
      'Bright Glow',
      'Warm Bloom',
    ]);
    expect(lines[3]?.parentElement).toHaveClass('select-apart');
    expect(lines[1]?.parentElement).not.toHaveClass('select-apart');
  });

  it('sets nothing apart when an effect has only the user’s presets; works outside the Scene view', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    store.commit(addEffect(layer.id, 'time.strobe', GLOW));
    const strobe = store.getState().project.scenes[0]!.layers[0]!.effects[0]!;
    const services = createPresetsServices();
    services.save({ ...warm, effect: 'time.strobe', name: 'My Strobe' });
    render(
      <PresetsProvider value={services}>
        <PresetRow effect={strobe} store={store} />
      </PresetsProvider>,
    );
    fireEvent.click(box());
    const line = within(screen.getByRole('listbox')).getByRole('option', {
      name: 'My Strobe',
    });
    expect(line.parentElement).not.toHaveClass('select-apart');
    fireEvent.click(line);
    expect(button('Apply')).toBeInTheDocument();
  });

  it('shows a line under the pointer in the preview, and nothing once the list closes', () => {
    const { shown, trial } = setup();
    fireEvent.click(box());
    fireEvent.mouseEnter(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'Bright Glow',
      }),
    );
    expect(shown()).toEqual(builtIn('Bright Glow').values);
    expect(trial()?.modal).toBe(false);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(trial()).toBeUndefined();
  });

  it('previews the chosen preset until Apply, which sets its values in one step', () => {
    const { store, effect, shown, trial, choose } = setup();
    choose('Soft Bloom');
    expect(shown()).toEqual(builtIn('Soft Bloom').values);
    expect(effect().parameters).not.toEqual(builtIn('Soft Bloom').values);
    const before = store.getState().revision;
    fireEvent.click(button('Apply'));
    expect(effect().parameters).toEqual(builtIn('Soft Bloom').values);
    expect(store.getState().revision).toBe(before + 1);
    expect(trial()).toBeUndefined();
    expect(box()).toHaveTextContent('Choose a look');
  });

  it('Cancel preview leaves the effect as it was', () => {
    const { effect, trial, choose } = setup();
    const before = effect().parameters;
    choose('Bright Glow');
    fireEvent.click(button('Cancel preview'));
    expect(trial()).toBeUndefined();
    expect(effect().parameters).toEqual(before);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('saves the effect’s values as a preset under a free name', () => {
    const { services, effect } = setup();
    fireEvent.click(button('Save as preset'));
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('Glow 1');
    expect(name).toHaveAttribute('data-uncommitted');
    fireEvent.click(button('Save'));
    expect(services.all.getState()).toContainEqual({
      effect: 'distort.glow',
      name: 'Glow 1',
      values: effect().parameters,
      mine: true,
    });
    expect(box()).toBeInTheDocument();
  });

  it('a name the user has turns Save into Replace, in two clicks', () => {
    const { services } = setup();
    fireEvent.click(button('Save as preset'));
    const name = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'warm bloom' } });
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'You have a Glow preset named so: Replace, or type another name.',
    );
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    fireEvent.click(button('Replace'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }));
    const mine = services.all.getState().filter((preset) => preset.mine);
    expect(mine.map((preset) => preset.name)).toEqual(['warm bloom']);
  });

  it('has no Save without a name; Escape and Cancel close the field', () => {
    setup();
    fireEvent.click(button('Save as preset'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: '  ' },
    });
    expect(button('Save')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    fireEvent.click(button('Save as preset'));
    fireEvent.click(button('Cancel'));
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  it('closes the field on Escape and leaves a dialog around it open', () => {
    const closeDialog = vi.fn();
    setup(closeDialog);
    fireEvent.click(button('Save as preset'));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    expect(closeDialog).not.toHaveBeenCalled();
  });

  it('renames and deletes the user’s own preset; a built-in one has neither', () => {
    const { services, choose } = setup();
    choose('Soft Bloom');
    expect(screen.queryByRole('button', { name: /^Rename / })).toBeNull();
    choose('Warm Bloom');
    fireEvent.click(button('Rename Warm Bloom'));
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('Warm Bloom');
    fireEvent.change(name, { target: { value: 'Hot Bloom' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    const mine = () =>
      services.all
        .getState()
        .filter((preset) => preset.mine)
        .map((preset) => preset.name);
    expect(mine()).toEqual(['Hot Bloom']);
    choose('Hot Bloom');
    fireEvent.click(button('Delete Hot Bloom'));
    expect(mine()).toEqual(['Hot Bloom']);
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }));
    expect(mine()).toEqual([]);
  });
});
