import { describe, expect, it } from 'vitest';
import { allTargets, savedValue, targetKey } from './bindings';
import { targetKind } from './definitions/controls';
import { EFFECT_FAMILIES, settingsOf } from '../effects';
import { settingsSchema } from '../effects/format';
import {
  addEffect,
  effectStanding,
  resetEffect,
  setEffectBypassed,
  setEffectParameter,
} from './effect-edits';
import {
  atDefaults,
  defaultsOf,
  effectName,
  KEEPING_EFFECTS,
  newEffect,
} from './effects';
import { createNewProject } from './new-project';
import { bounded, EFFECT_PARAMETERS, specOf } from './parameters';
import { parseProject, type EffectId, type Project } from './project';
import { createProjectStore } from './project-store';
import {
  previewContext,
  remembers,
  renderContexts,
  shownContext,
} from './render-snapshot';
import { settings } from './test-effects';
import { sequentialIds } from './test-ids';
import { layerGroups } from './timeline';

const EFFECT = '00000000-0000-4000-8000-0000000000f1' as EffectId;
const maskIds = () => sequentialIds(0x100);

function withEffect(definitionId: string) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  store.commit(addEffect(layer().id, definitionId, EFFECT, maskIds()));
  const effect = () => layer().effects[0]!;
  return { store, layer, effect };
}

describe('an effect this version does not have', () => {
  it('is named by its ID, has no setting, and keeps no frames', () => {
    expect(effectName('color.plasma')).toBe('color.plasma');
    expect(effectName('time.echo')).toBe('Echo');
    expect(defaultsOf({ definitionId: 'color.plasma' })).toEqual({});
    expect(KEEPING_EFFECTS.has('color.plasma')).toBe(false);
  });

  it('is not added: the project check refuses it', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    expect(newEffect('color.plasma', EFFECT).definitionVersion).toBe(0);
    expect(store.commit(addEffect(layer.id, 'color.plasma', EFFECT)).ok).toBe(
      false,
    );
  });
});

describe('the effect catalog', () => {
  it('lists Color, then the Time effects that keep history, by name', () => {
    const KNOWN = [
      'color.adjustment',
      'time.echo',
      'time.feedback',
      'time.freeze',
      'time.trails',
    ];
    const families = EFFECT_FAMILIES.map(({ family, name, effects }) => ({
      family,
      name,
      effects: effects
        .map((effect) => effect.id)
        .filter((id) => KNOWN.includes(id)),
    })).filter(({ effects }) => effects.length > 0);
    expect(families).toEqual([
      { family: 'color', name: 'Color', effects: ['color.adjustment'] },
      {
        family: 'time',
        name: 'Time',
        effects: ['time.echo', 'time.feedback', 'time.freeze', 'time.trails'],
      },
    ]);
    expect([...KEEPING_EFFECTS].filter((id) => KNOWN.includes(id))).toEqual(
      families[1]?.effects,
    );
  });

  it.each(
    EFFECT_FAMILIES.flatMap((family) =>
      family.effects.map((effect) => effect.id),
    ),
  )(
    'adds %s at its defaults, not bypassed, as a valid project',
    (definitionId) => {
      const { store, effect } = withEffect(definitionId);
      expect(effect()).toEqual(newEffect(definitionId, EFFECT, maskIds()));
      expect(effect().bypassed).toBe(false);
      expect(atDefaults(effect())).toBe(true);
      expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
        'effect.add',
      ]);
    },
  );

  it('has the settings the analysis agreed', () => {
    expect(newEffect('time.feedback', EFFECT).parameters).toEqual({
      amount: 0.8,
      decay: 0.5,
      scale: 1,
      rotation: 0,
      'drift-x': 0,
      'drift-y': 0,
      blend: 'screen',
    });
    expect(newEffect('time.trails', EFFECT).parameters).toEqual({
      decay: 0.7,
      scale: 1,
      rotation: 0,
      'drift-x': 0,
      'drift-y': 0,
      blend: 'lighten',
    });
    expect(newEffect('time.freeze', EFFECT).parameters).toEqual({
      frozen: false,
      release: 500,
    });
    expect(newEffect('time.echo', EFFECT).parameters).toEqual({
      delay: 4,
      mix: 0.5,
      repeat: 0,
      blend: 'screen',
    });
  });
});

describe('Time effect settings', () => {
  it.each([
    ['delay', 0],
    ['delay', 9],
    ['delay', 2.5],
    ['mix', 1.01],
    ['repeat', 0.96],
    ['repeat', -0.01],
  ])('Echo refuses %s %s', (key, value) => {
    const parse = (change: object) =>
      settingsSchema(settingsOf('time.echo')).safeParse({
        ...defaultsOf({ definitionId: 'time.echo' }),
        ...change,
      }).success;
    expect(parse({})).toBe(true);
    expect(parse({ [key]: value })).toBe(false);
  });

  it('Freeze refuses a release past 2000 ms or in fractions', () => {
    const parse = (release: number) =>
      settingsSchema(settingsOf('time.freeze')).safeParse({
        frozen: false,
        release,
      }).success;
    expect(parse(2000)).toBe(true);
    expect(parse(2001)).toBe(false);
    expect(parse(10.5)).toBe(false);
  });

  it('Feedback refuses an unknown blend', () => {
    expect(
      settingsSchema(settingsOf('time.feedback')).safeParse({
        ...defaultsOf({ definitionId: 'time.feedback' }),
        blend: 'multiply',
      }).success,
    ).toBe(false);
  });

  it('rounds a driven delay to whole frames, inside its range', () => {
    const spec = specOf(EFFECT_PARAMETERS['time.echo'], 'delay')!;
    expect(bounded(3.6, spec)).toBe(4);
    expect(bounded(12, spec)).toBe(8);
    expect(bounded(0.2, spec)).toBe(1);
  });

  it.each([
    ['time.feedback', 'decay', 0.2, 'effect.setting/time.feedback/decay'],
    ['time.feedback', 'amount', 0.5, 'effect.setting/time.feedback/amount'],
    ['time.trails', 'rotation', 45, 'effect.setting/time.trails/rotation'],
    ['time.trails', 'blend', 'add', 'effect.setting/time.trails/blend'],
    ['time.freeze', 'frozen', true, 'effect.setting/time.freeze/frozen'],
    ['time.freeze', 'release', 1000, 'effect.setting/time.freeze/release'],
    ['time.echo', 'delay', 6, 'effect.setting/time.echo/delay'],
    ['time.echo', 'mix', 0.25, 'effect.setting/time.echo/mix'],
    ['time.echo', 'repeat', 0.5, 'effect.setting/time.echo/repeat'],
    ['time.echo', 'blend', 'normal', 'effect.setting/time.echo/blend'],
  ] as const)('%s: sets %s as one edit labeled %s', (id, key, value, label) => {
    const { store, effect } = withEffect(id);
    store.commit(setEffectParameter(effect(), key, value));
    expect(settings(effect())[key]).toBe(value);
    expect(store.getState().undoStack.at(-1)?.label).toBe(label);
  });

  it('refuses a setting the definition does not have', () => {
    const { store, effect } = withEffect('time.echo');
    const before = effect();
    expect(store.commit(setEffectParameter(effect(), 'decay', 0.1)).ok).toBe(
      false,
    );
    expect(effect()).toEqual(before);
  });

  it('Reset to defaults restores the definition defaults and keeps Bypass', () => {
    const { store, effect } = withEffect('time.trails');
    store.commit(setEffectParameter(effect(), 'decay', 0.1));
    store.commit(setEffectBypassed(EFFECT, true));
    expect(effectStanding([effect()], effect()).atDefaults).toBe(false);
    store.commit(resetEffect(EFFECT));
    expect(effect().parameters).toEqual(
      defaultsOf({ definitionId: 'time.trails' }),
    );
    expect(effect().bypassed).toBe(true);
    expect(effectStanding([effect()], effect()).atDefaults).toBe(true);
  });

  it('saves and reads back every Time effect', () => {
    const { store } = withEffect('time.freeze');
    const layerId = store.getState().project.scenes[0]!.layers[0]!.id;
    for (const [index, id] of (
      ['time.feedback', 'time.trails', 'time.echo'] as const
    ).entries()) {
      store.commit(
        addEffect(
          layerId,
          id,
          `00000000-0000-4000-8000-00000000000${String(index)}` as EffectId,
        ),
      );
    }
    const saved = JSON.parse(
      JSON.stringify(store.getState().project),
    ) as unknown;
    const read = parseProject(saved);
    expect(read.ok && read.project).toEqual(store.getState().project);
  });
});

describe('Frozen as a switch', () => {
  it('is a Timeline on/off lane of a Freeze effect only', () => {
    const { layer } = withEffect('time.freeze');
    const group = layerGroups(layer()).find((entry) => entry.owner === EFFECT);
    expect(
      group?.targets.map((target) => [target.key, target.kind.type]),
    ).toEqual([
      ['bypassed', 'switch'],
      ['frozen', 'switch'],
      ['release', 'number'],
    ]);
    const other = withEffect('time.trails');
    expect(
      layerGroups(other.layer())
        .flatMap((entry) => entry.targets)
        .some((target) => target.key === 'frozen'),
    ).toBe(false);
  });

  it('is a binary binding target with its own live key and saved value', () => {
    const { store, effect } = withEffect('time.freeze');
    const target = { kind: 'switch', owner: EFFECT, key: 'frozen' } as const;
    const project = (): Project => store.getState().project;
    expect(
      allTargets(project()).some(
        (spec) => JSON.stringify(spec.target) === JSON.stringify(target),
      ),
    ).toBe(true);
    expect(targetKind(target)).toBe('binary');
    expect(targetKey(target)).toBe(`${EFFECT}/frozen`);
    expect(savedValue(project(), target)).toBe(0);
    store.commit(setEffectParameter(effect(), 'frozen', true));
    expect(savedValue(project(), target)).toBe(1);
  });

  it('has no saved value for a switch its effect does not have', () => {
    const { store } = withEffect('time.freeze');
    const saved = (owner: string, key: string) =>
      savedValue(store.getState().project, { kind: 'switch', owner, key });
    expect(saved(EFFECT, 'release')).toBeUndefined();
    expect(saved(EFFECT, 'missing')).toBeUndefined();
    expect(saved('00000000-0000-4000-8000-0000000000ff', 'frozen')).toBe(
      undefined,
    );
  });
});

describe('renders of a scene with history', () => {
  it('remembers once it has a Time effect, bypassed or not', () => {
    const { store } = withEffect('color.adjustment');
    expect(remembers(store.getState().project.scenes[0]!)).toBe(false);
    const timed = withEffect('time.freeze');
    timed.store.commit(setEffectBypassed(EFFECT, true));
    expect(remembers(timed.store.getState().project.scenes[0]!)).toBe(true);
  });

  it('previews apart from the surfaces On Air', () => {
    const { store } = withEffect('time.trails');
    const scene = store.getState().project.scenes[0]!;
    expect(previewContext(scene, undefined, true).key).toBe(`${scene.id}#live`);
  });

  it('renders once for every surface showing it, apart from the preview On Air', () => {
    const { store } = withEffect('time.trails');
    const project = store.getState().project;
    const scene = project.scenes[0]!;
    expect(shownContext(scene.id).key).toBe(scene.id);
    expect(
      renderContexts(project, {
        preview: scene.id,
        inspect: undefined,
        scenes: new Set([scene.id]),
        onAir: true,
      }).map((context) => context.key),
    ).toEqual([`${scene.id}#live`, scene.id]);
  });

  it('shares the surfaces’ render with the preview Off Air', () => {
    const { store } = withEffect('time.trails');
    const project = store.getState().project;
    const scene = project.scenes[0]!;
    expect(previewContext(scene, undefined, false).key).toBe(scene.id);
    expect(
      renderContexts(project, {
        preview: scene.id,
        inspect: undefined,
        scenes: new Set([scene.id]),
        onAir: false,
      }).map((context) => context.key),
    ).toEqual([scene.id]);
  });

  it('shares one render with the preview for scenes without history', () => {
    const { store } = withEffect('color.adjustment');
    const project = store.getState().project;
    const scene = project.scenes[0]!;
    expect(previewContext(scene, undefined, true).key).toBe(scene.id);
    expect(
      renderContexts(project, {
        preview: scene.id,
        inspect: undefined,
        scenes: new Set([scene.id]),
        onAir: true,
      }).map((context) => context.key),
    ).toEqual([scene.id]);
  });
});
