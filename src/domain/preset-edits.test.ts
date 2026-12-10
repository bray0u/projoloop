import { describe, expect, it } from 'vitest';
import { newBinding } from './bindings';
import { KEYBOARD } from './definitions/controls';
import { addOutput, addSurface } from './map-edits';
import { createNewProject } from './new-project';
import { onAirGuard } from './on-air';
import {
  createPreset,
  deletePreset,
  duplicatePreset,
  nextPresetName,
  clearPresetValues,
  renamePreset,
  setAutoIncluded,
  setPresetOutput,
  setPresetScene,
  updatePreset,
} from './preset-edits';
import { createProjectStore } from './project-store';
import type { ShowPreset } from './show';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const { outputDestinations, mappingSurfaces } =
    project().projectionArrangement;
  const preset: ShowPreset = {
    id: id(0xe0),
    name: nextPresetName(project()),
    destinations: [outputDestinations[0]!.id],
    surfaces: [{ id: mappingSurfaces[0]!.id, scene: project().scenes[0]!.id }],
    values: [{ target: { kind: 'visibility', layer: id(0x1) }, value: 1 }],
  };
  return { store, project, preset };
}

describe('show preset edits', () => {
  it('creates Preset 1, then suggests Preset 2', () => {
    const { store, project, preset } = setup();
    expect(store.commit(createPreset(preset))).toEqual({ ok: true });
    expect(project().showPresets).toEqual([preset]);
    expect(preset.name).toBe('Preset 1');
    expect(nextPresetName(project())).toBe('Preset 2');
  });

  it('updates what it recalls, keeping its manual values unless given new ones', () => {
    const { store, project, preset } = setup();
    store.commit(createPreset(preset));
    store.commit(
      updatePreset(preset.id, {
        destinations: preset.destinations,
        surfaces: [{ id: preset.surfaces[0]!.id, scene: null }],
        values: undefined,
      }),
    );
    expect(project().showPresets[0]).toMatchObject({
      surfaces: [{ scene: null }],
      values: preset.values,
    });
    store.commit(
      updatePreset(preset.id, {
        destinations: preset.destinations,
        surfaces: preset.surfaces,
        values: [],
      }),
    );
    expect(project().showPresets[0]!.values).toEqual([]);
  });

  it('sets the scene of a surface, Off too; a surface it did not hold joins it', () => {
    const { store, project, preset } = setup();
    store.commit(createPreset(preset));
    const surface = preset.surfaces[0]!.id;
    store.commit(setPresetScene(preset.id, surface, null));
    expect(project().showPresets[0]!.surfaces).toEqual([
      { id: surface, scene: null },
    ]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.scene');
    store.commit(setPresetScene(preset.id, id(0x77), project().scenes[0]!.id));
    expect(project().showPresets[0]!.surfaces).toEqual([
      { id: surface, scene: null },
      { id: id(0x77), scene: project().scenes[0]!.id },
    ]);
    store.commit(setPresetScene(id(0x99), surface, project().scenes[0]!.id));
    expect(project().showPresets[0]!.surfaces[0]!.scene).toBeNull();
  });

  it('takes an output out with its surfaces, and back in with them Off, in project order', () => {
    const { store, project, preset } = setup();
    const first = preset.destinations[0]!;
    store.commit(addSurface(first as never, id(0x51)));
    store.commit(addOutput(id(0x60), id(0x61)));
    store.commit(
      createPreset({
        ...preset,
        destinations: [first, id(0x60)],
        surfaces: [
          ...preset.surfaces,
          { id: id(0x51), scene: null },
          { id: id(0x61), scene: project().scenes[0]!.id },
        ],
      }),
    );
    const held = () => project().showPresets[0]!;
    store.commit(setPresetOutput(preset.id, first, false));
    expect(held().destinations).toEqual([id(0x60)]);
    expect(held().surfaces).toEqual([
      { id: id(0x61), scene: project().scenes[0]!.id },
    ]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.output');
    const kept = held();
    store.commit(setPresetOutput(preset.id, id(0x60), false));
    store.commit(setPresetOutput(preset.id, id(0x60), true));
    expect(held()).toBe(kept);
    store.commit(setPresetOutput(preset.id, first, true));
    expect(held().destinations).toEqual([first, id(0x60)]);
    expect(held().surfaces).toEqual([
      { id: id(0x61), scene: project().scenes[0]!.id },
      { id: preset.surfaces[0]!.id, scene: null },
      { id: id(0x51), scene: null },
    ]);
  });

  it('keeps the scene of a surface it holds when its output comes in', () => {
    const { store, project, preset } = setup();
    store.commit(addOutput(id(0x60), id(0x61)));
    store.commit(
      createPreset({
        ...preset,
        surfaces: [
          ...preset.surfaces,
          { id: id(0x61), scene: project().scenes[0]!.id },
        ],
      }),
    );
    store.commit(setPresetOutput(preset.id, id(0x60), true));
    expect(project().showPresets[0]!.surfaces).toHaveLength(2);
    expect(project().showPresets[0]!.surfaces[1]!.scene).not.toBeNull();
  });

  it('drops its manual values', () => {
    const { store, project, preset } = setup();
    store.commit(createPreset(preset));
    store.commit(clearPresetValues(preset.id));
    expect(project().showPresets[0]!.values).toEqual([]);
    expect(project().showPresets[0]!.surfaces).toEqual(preset.surfaces);
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.values');
  });

  it('renames, duplicates right after, and deletes', () => {
    const { store, project, preset } = setup();
    store.commit(createPreset(preset));
    store.commit(renamePreset(preset.id, 'Intro'));
    store.commit(duplicatePreset(preset.id, id(0xe1)));
    expect(project().showPresets.map((entry) => entry.name)).toEqual([
      'Intro',
      'Intro copy',
    ]);
    store.commit(deletePreset(preset.id));
    expect(project().showPresets.map((entry) => entry.id)).toEqual([id(0xe1)]);
  });

  it('puts a copy between the preset and the next, keeping the next', () => {
    const { store, project, preset } = setup();
    store.commit(createPreset(preset));
    store.commit(createPreset({ ...preset, id: id(0xe2), name: 'Next' }));
    store.commit(duplicatePreset(preset.id, id(0xe1)));
    expect(project().showPresets.map((entry) => entry.name)).toEqual([
      'Preset 1',
      'Preset 1 copy',
      'Next',
    ]);
  });

  it('deletes a preset a binding recalls, with that binding; Undo restores both', () => {
    const { store, project, preset } = setup();
    store.commit(createPreset(preset));
    const binding = newBinding({
      id: id(0xb1),
      controller: KEYBOARD,
      control: { type: 'key', code: 'KeyP' },
      spec: {
        target: { kind: 'recall', preset: preset.id },
        range: { min: 0, max: 1 },
        scale: 1,
      },
    });
    expect(binding.behavior).toBe('trigger');
    store.commit({
      label: 'binding.add',
      change(draft) {
        draft.bindings.push(binding);
      },
    });
    store.commit(deletePreset(preset.id));
    expect(project().showPresets).toEqual([]);
    expect(project().bindings).toEqual([]);
    store.undo();
    expect(project().showPresets).toHaveLength(1);
    expect(project().bindings).toEqual([binding]);
  });
});

describe('the On Air guard', () => {
  const reason = 'Off Air only: leave On Air to change this.';

  it('lets only tap tempo through while Editing is Locked', () => {
    const guard = onAirGuard({ editing: 'locked', liveEdit: [] });
    expect(guard('beat.tap')).toBeUndefined();
    expect(guard('preset.add')).toBe(reason);
    expect(guard('layer.opacity')).toBe(reason);
    expect(guard('surface.corners')).toBe(reason);
  });

  it('lets show preset edits through with Editing Enabled', () => {
    const guard = onAirGuard({ editing: 'enabled', liveEdit: [] });
    expect(guard('preset.update')).toBeUndefined();
    expect(guard('scene.add')).toBe(reason);
  });

  it('lets alignment through while a destination has LIVE EDIT', () => {
    const guard = onAirGuard({ editing: 'locked', liveEdit: ['o1'] });
    expect(guard('surface.corners')).toBeUndefined();
    expect(guard('output.delete')).toBe(reason);
  });
});

describe('Auto’s left-out items', () => {
  function items() {
    const kit = setup();
    kit.store.commit(createPreset(kit.preset));
    const a = kit.project().scenes[0]!.id as string;
    const b = kit.preset.id as string;
    const left = () => kit.project().auto.leftOut;
    return { ...kit, a, b, left };
  }

  it('leaves an item out once, and includes it again', () => {
    const { store, a, b, left } = items();
    store.commit(setAutoIncluded(a, false));
    store.commit(setAutoIncluded(b, false));
    store.commit(setAutoIncluded(a, false));
    expect(left()).toEqual([a, b]);
    store.commit(setAutoIncluded(a, true));
    expect(left()).toEqual([b]);
  });

  it('changes nothing for an item included already', () => {
    const { store, a, b, left } = items();
    store.commit(setAutoIncluded(b, false));
    store.commit(setAutoIncluded(a, true));
    expect(left()).toEqual([b]);
  });
});
