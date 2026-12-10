import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { EFFECT_FAMILIES, effectFile } from '../effects';
import { FLOCK_MOST } from '../effects/emitter';
import { defaultSettings } from '../effects/format';
import { SHARED_KEYS } from '../masks/format';
import { MASKS, maskFile } from '../masks/format/registry';
import { addReaction, newReaction } from './audio-edits';
import { BUILT_IN_ENTRIES, BUILT_IN_PRESETS } from './built-in-presets';
import type { ReactionId } from './definitions/audio';
import { addEffect, applyPreset } from './effect-edits';
import { addMask, applyMaskPreset, setMaskWay } from './mask-edits';
import { createNewProject } from './new-project';
import type { EffectId, MaskId, Project } from './project';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';
import { parsePreset, presetFile, presetsOf, type Preset } from './presets';

const blur = (values: Record<string, unknown>, name = 'Soft') => ({
  effect: 'distort.blur',
  version: 1,
  name,
  values,
});

describe('parsePreset', () => {
  it('fills a setting the file lacks with its default, and drops one the effect lacks', () => {
    expect(parsePreset(blur({ radius: 0.05, gone: 3 }), true)).toEqual({
      effect: 'distort.blur',
      name: 'Soft',
      values: { radius: 0.05, amount: 1 },
      mine: true,
    });
  });

  it('is no preset for an effect this version lacks, a value out of range, or a bad file', () => {
    expect(
      parsePreset({ ...blur({}), effect: 'distort.nothing' }, true),
    ).toBeUndefined();
    expect(parsePreset(blur({ radius: 5 }), true)).toBeUndefined();
    expect(parsePreset(blur({ radius: 'wide' }), true)).toBeUndefined();
    expect(parsePreset(blur({}, '   '), true)).toBeUndefined();
    expect(parsePreset('not a preset', true)).toBeUndefined();
  });

  it('keeps its name trimmed', () => {
    expect(parsePreset(blur({}, '  Soft  '), false)?.name).toBe('Soft');
  });
});

describe('presetFile', () => {
  it('holds the effect’s version now, and reads back the same', () => {
    const preset = parsePreset(blur({ radius: 0.05 }), true)!;
    const file = presetFile(preset);
    expect(file.version).toBe(effectFile('distort.blur')?.version);
    expect(parsePreset(file, true)).toEqual(preset);
  });

  it('holds version 0 for an effect this version lacks', () => {
    expect(
      presetFile({ effect: 'distort.gone', name: 'Old', values: {} }).version,
    ).toBe(0);
  });
});

describe('presetsOf', () => {
  it('lists the built-in ones in their order, then the user’s by name', () => {
    const of = (name: string, mine: boolean): Preset => ({
      effect: 'distort.blur',
      name,
      values: {},
      mine,
    });
    const other = { ...of('Other', true), effect: 'distort.glow' };
    const listed = presetsOf('distort.blur', [
      of('Zoom', true),
      of('Strong Blur', false),
      other,
      of('Amber', true),
      of('Soft Focus', false),
    ]);
    expect(listed.map(({ name }) => name)).toEqual([
      'Strong Blur',
      'Soft Focus',
      'Amber',
      'Zoom',
    ]);
  });

  it('lists a user’s preset of a built-in one’s name beside it', () => {
    const glow = (mine: boolean): Preset => ({
      effect: 'distort.glow',
      name: 'Bright Glow',
      values: {},
      mine,
    });
    expect(presetsOf('distort.glow', [glow(true), glow(false)])).toEqual([
      glow(false),
      glow(true),
    ]);
  });
});

describe('the built-in presets', () => {
  it('each passes its effect’s settings: none is lost', () => {
    expect(BUILT_IN_PRESETS).toHaveLength(BUILT_IN_ENTRIES.length);
    expect(BUILT_IN_PRESETS).toHaveLength(47);
  });

  it('gives Particles nine looks, each unlike the others and unlike its effect’s start', () => {
    const looks = (effect: string) => presetsOf(effect, BUILT_IN_PRESETS);
    expect(looks('emit.particles').map(({ name }) => name)).toEqual([
      'Fireworks',
      'Flock',
      'Starfield',
      'Embers',
      'Snow',
      'Edge Sparks',
      'Vortex',
      'Fountain',
      'Beat Burst',
    ]);
    const start = defaultSettings(effectFile('emit.particles')!.settings);
    const all = [start, ...looks('emit.particles').map(({ values }) => values)];
    expect(new Set(all.map((values) => JSON.stringify(values))).size).toBe(
      all.length,
    );
  });

  it('keeps a flock under the 3,072 particles a flock holds', () => {
    const flock = BUILT_IN_PRESETS.find(({ name }) => name === 'Flock')!;
    expect(flock.values.motion).toBe('flock');
    expect(
      Number(flock.values.amount) * Number(flock.values.life),
    ).toBeLessThan(FLOCK_MOST);
  });

  it('keeps a steady Amount beside Beat Burst’s Burst, so particles show while the beat clock is stopped', () => {
    const burst = BUILT_IN_PRESETS.find(({ name }) => name === 'Beat Burst')!;
    expect(Number(burst.values.burst)).toBeGreaterThan(0);
    expect(Number(burst.values.amount)).toBeGreaterThan(0);
  });

  it('each sets only settings its effect has', () => {
    for (const entry of BUILT_IN_ENTRIES) {
      const keys = Object.keys(
        defaultSettings(effectFile(entry.effect)!.settings),
      );
      expect(keys).toEqual(expect.arrayContaining(Object.keys(entry.values)));
    }
  });

  it('come two or more per effect, under names of their own; Strobe has none', () => {
    const effects = new Set(BUILT_IN_PRESETS.map(({ effect }) => effect));
    for (const effect of effects) {
      const names = presetsOf(effect, BUILT_IN_PRESETS).map(({ name }) => name);
      expect(names.length).toBeGreaterThanOrEqual(2);
      expect(new Set(names).size).toBe(names.length);
    }
    expect(effects.has('time.strobe')).toBe(false);
  });
});

const SHAPE_START = {
  shape: 'ellipse',
  'center-x': 0.5,
  'center-y': 0.5,
  width: 0.5,
  height: 0.5,
  rotation: 0,
};

const oval = (values: Record<string, unknown>, more = {}) => ({
  mask: 'shape',
  version: 1,
  name: 'Oval',
  values,
  ...more,
});

describe('a mask preset', () => {
  it('fills what the file lacks with its default, and drops what the kind lacks', () => {
    expect(
      parsePreset(
        oval({ width: 0.8, gone: 3 }, { shared: { feather: 0.2 } }),
        true,
      ),
    ).toEqual({
      mask: 'shape',
      name: 'Oval',
      values: { ...SHAPE_START, width: 0.8 },
      shared: { invert: false, feather: 0.2, strength: 1 },
      mine: true,
    });
    expect(parsePreset(oval({}), true)).toMatchObject({
      shared: { invert: false, feather: 0, strength: 1 },
    });
  });

  it('is no preset for a kind this version lacks, or a value out of range', () => {
    expect(parsePreset({ ...oval({}), mask: 'nothing' }, true)).toBeUndefined();
    expect(parsePreset(oval({ width: 9 }), true)).toBeUndefined();
    expect(
      parsePreset(oval({}, { shared: { feather: 2 } }), true),
    ).toBeUndefined();
    expect(
      parsePreset(oval({}, { shared: { invert: 'yes' } }), true),
    ).toBeUndefined();
  });

  it('holds the kind’s version now, and reads back the same', () => {
    const preset = parsePreset(
      oval({ rotation: 30 }, { shared: { invert: true, strength: 0.5 } }),
      true,
    )!;
    const file = presetFile(preset);
    expect(file).toEqual({
      mask: 'shape',
      version: maskFile('shape')?.version,
      name: 'Oval',
      values: { ...SHAPE_START, rotation: 30 },
      shared: { invert: true, feather: 0, strength: 0.5 },
    });
    expect(parsePreset(file, true)).toEqual(preset);
  });

  it('holds version 0 for a kind this version lacks', () => {
    const gone = {
      mask: 'gone',
      name: 'Old',
      values: {},
      shared: { invert: false, feather: 0, strength: 1 },
    };
    expect(presetFile(gone).version).toBe(0);
  });

  it('is listed with its kind only, apart from an effect’s', () => {
    const shape = parsePreset(oval({}), true)!;
    const glow: Preset = {
      effect: 'distort.glow',
      name: 'Oval',
      values: {},
      mine: true,
    };
    expect(presetsOf('shape', [glow, shape])).toEqual([shape]);
    expect(presetsOf('distort.glow', [glow, shape])).toEqual([glow]);
  });

  it('has a folder no effect’s presets share: no mask kind has an effect’s ID', () => {
    const effects = new Set(
      EFFECT_FAMILIES.flatMap(({ effects: files }) =>
        files.map((file) => file.id),
      ),
    );
    expect(MASKS.filter((mask) => effects.has(mask.id))).toEqual([]);
  });

  it('keeps the shared settings apart: no mask kind has a setting of theirs', () => {
    const keys = MASKS.flatMap((mask) => mask.settings.map(({ key }) => key));
    expect(keys.filter((key) => SHARED_KEYS.includes(key))).toEqual([]);
  });
});

describe('the mask preset edits', () => {
  const MASK = '00000000-0000-4000-8000-0000000000ee' as MaskId;
  const FIRST = '00000000-0000-4000-8000-0000000000ed' as MaskId;
  const look = {
    values: { ...SHAPE_START, width: 0.8 },
    shared: { invert: true, feather: 0.2, strength: 0.6 },
  };
  const withLayer = () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = () => store.getState().project.scenes[0]!.layers[0]!;
    return { store, layer, mask: () => layer().masks[0] };
  };

  it('adds a mask with a preset’s values in one edit; its way is its place’s', () => {
    const { store, layer, mask } = withLayer();
    const edit = addMask(layer().id, 'shape', MASK, look);
    expect(edit.label).toBe('mask.add');
    store.commit(edit);
    expect(mask()).toMatchObject({
      definitionId: 'shape',
      way: 'intersect',
      parameters: look.values,
      ...look.shared,
    });
  });

  it('applies a preset’s values and shared settings; its way, reactions and lanes stay', () => {
    const { store, layer } = withLayer();
    store.commit(addMask(layer().id, 'gradient', FIRST));
    store.commit(addMask(layer().id, 'shape', MASK));
    store.commit(setMaskWay(MASK, 'subtract'));
    const mask = () => layer().masks[1];
    store.commit(
      addReaction(
        layer().id,
        newReaction(
          '00000000-0000-4000-8000-0000000000ef' as ReactionId,
          { owner: MASK, key: 'width' },
          null,
        ),
      ),
    );
    const reactions = layer().reactions;
    const edit = applyMaskPreset(MASK, { mask: 'shape', ...look });
    expect(edit.label).toBe('mask.preset');
    store.commit(edit);
    expect(mask()).toMatchObject({
      way: 'subtract',
      parameters: look.values,
      ...look.shared,
    });
    expect(layer().reactions).toEqual(reactions);
  });

  it('leaves a mask of another kind as it is', () => {
    const { store, layer, mask } = withLayer();
    store.commit(addMask(layer().id, 'gradient', MASK));
    const before = mask();
    store.commit(applyMaskPreset(MASK, { mask: 'shape', ...look }));
    expect(mask()).toEqual(before);
  });
});

describe('the preset edits', () => {
  const start = () => createNewProject(sequentialIds());
  const layerOf = (project: Project) => project.scenes[0]!.layers[0]!;
  const ID = '00000000-0000-4000-8000-0000000000cc' as EffectId;
  const bright = BUILT_IN_PRESETS.find(({ name }) => name === 'Bright Glow')!;

  it('adds an effect with a preset’s values, in one edit', () => {
    const project = start();
    const edit = addEffect(
      layerOf(project).id,
      'distort.glow',
      ID,
      undefined,
      bright.values,
    );
    const after = produce(project, (draft) => {
      edit.change(draft);
    });
    expect(edit.label).toBe('effect.add');
    expect(layerOf(after).effects[0]?.parameters).toEqual(bright.values);
  });

  it('applies a preset’s values; the effect’s reactions stay', () => {
    const project = produce(start(), (draft) => {
      addEffect(
        draft.scenes[0]!.layers[0]!.id,
        'color.hue-shift',
        ID,
        sequentialIds(100),
      ).change(draft);
    });
    const values = { ...layerOf(project).effects[0]!.parameters, amount: 0.5 };
    const edit = applyPreset(ID, values);
    const after = produce(project, (draft) => {
      edit.change(draft);
    });
    expect(edit.label).toBe('effect.preset');
    expect(layerOf(after).effects[0]?.parameters).toEqual(values);
    expect(layerOf(project).reactions).toHaveLength(1);
    expect(layerOf(after).reactions).toEqual(layerOf(project).reactions);
  });
});
