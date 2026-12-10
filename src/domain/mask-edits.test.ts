import { describe, expect, it } from 'vitest';
import { addReaction, newReaction } from './audio-edits';
import { layerTargets, savedValue } from './bindings';
import type { ReactionId } from './definitions/audio';
import { editText } from './edit-text';
import { deleteLayer, layerOwners } from './edits';
import { duplicateLayer } from './scene-edits';
import { addEffect, deleteEffect, duplicateEffect } from './effect-edits';
import {
  addMask,
  deleteMask,
  labeledMaskSetting,
  maskSettingLabel,
  moveMask,
  setMaskAmount,
  setMaskInvert,
  setMaskKind,
  setMaskSetting,
  setMaskWay,
} from './mask-edits';
import { layerMasks, maskParameters, maskPart, newMask } from './masks';
import { createNewProject } from './new-project';
import {
  parseProject,
  projectFileText,
  reactiveSettings,
  type EffectId,
  type MaskId,
  type Project,
} from './project';
import { createProjectStore } from './project-store';
import { duplicateScene } from './scene-edits';
import { settingValue } from './setting-values';
import { labelText } from './strings';
import { sequentialIds } from './test-ids';
import { layerGroups, type PointId } from './timeline';
import { addPoint } from './timeline-edits';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const EFFECT = id(501) as EffectId;
const MASK = id(502) as MaskId;
const OTHER = id(503) as MaskId;

function withEffect() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const scene = () => project().scenes[0]!;
  const layer = () => scene().layers[0]!;
  store.commit(addEffect(layer().id, 'color.adjustment', EFFECT));
  const effect = () => layer().effects[0]!;
  const mask = () => effect().masks[0];
  return { store, project, scene, layer, effect, mask };
}

function withDrivenMask() {
  const made = withEffect();
  const { store, scene, layer } = made;
  store.commit(addMask(EFFECT, 'shape', MASK));
  const reaction = (n: number, key: string) =>
    addReaction(
      layer().id,
      newReaction(id(600 + n) as ReactionId, { owner: MASK, key }, null),
    );
  store.commit(reaction(1, 'width'));
  store.commit(reaction(2, 'feather'));
  const point = (n: number, key: string, value: number | boolean) =>
    addPoint(
      scene().id,
      { owner: MASK, key },
      { id: id(700 + n) as PointId, beat: 0, value },
    );
  store.commit(point(1, 'center-x', 0.25));
  store.commit(point(2, 'strength', 0.5));
  store.commit(point(3, 'invert', true));
  const driven = () => ({
    reactions: layer().reactions.map((entry) => entry.target.key),
    lanes: scene().timeline.lanes.map((lane) => lane.target.key),
  });
  return { ...made, driven };
}

describe('the mask of an effect', () => {
  it('is not there on a new effect: it applies everywhere', () => {
    expect(withEffect().effect().masks).toEqual([]);
  });

  it('starts at its kind defaults: the full mask, hard-edged, not inverted', () => {
    const { store, mask } = withEffect();
    const result = store.commit(addMask(EFFECT, 'shape', MASK));
    expect(result.ok).toBe(true);
    expect(mask()).toEqual({
      id: MASK,
      definitionId: 'shape',
      definitionVersion: 1,
      way: 'intersect',
      invert: false,
      feather: 0,
      strength: 1,
      parameters: {
        shape: 'ellipse',
        'center-x': 0.5,
        'center-y': 0.5,
        width: 0.5,
        height: 0.5,
        rotation: 0,
      },
    });
    expect(mask()).toEqual(newMask('shape', MASK));
    expect(editText(store.getState().undoStack.at(-1)!.label)).toBe('Add mask');
  });

  it('is saved with its effect and opens again', () => {
    const { store, project } = withDrivenMask();
    store.commit(setMaskAmount(MASK, 'feather', 0.3));
    const saved = JSON.parse(projectFileText(project())) as Project;
    expect(parseProject(saved)).toEqual({ ok: true, project: project() });
    expect(Object.keys(saved.scenes[0]!.layers[0]!.effects[0]!)).toEqual([
      'id',
      'definitionId',
      'definitionVersion',
      'bypassed',
      'parameters',
      'masks',
    ]);
  });

  it.each([
    ['a kind this version does not have', { definitionId: 'missing' }],
    ['another version of its kind', { definitionVersion: 2 }],
    ['a feather past 100%', { feather: 1.5 }],
    ['a strength under 0', { strength: -0.1 }],
    ['an invert that is no switch', { invert: 1 }],
    ['a way that is not one', { way: 'blend' }],
    ['a first way other than Intersect', { way: 'add' }],
    ['a setting its kind does not have', { parameters: { threshold: 0.5 } }],
    ['the ID of its effect', { id: EFFECT }],
  ])('is refused with %s', (_name, change) => {
    const { store, project } = withEffect();
    store.commit(addMask(EFFECT, 'shape', MASK));
    const saved = JSON.parse(projectFileText(project())) as Project;
    Object.assign(saved.scenes[0]!.layers[0]!.effects[0]!.masks[0]!, change);
    expect(parseProject(saved).ok).toBe(false);
  });

  it('changes nothing on an owner or a mask that is not there, or to the same kind', () => {
    const { store, project, effect } = withEffect();
    const before = project();
    store.commit(addMask(id(999) as EffectId, 'shape', MASK));
    store.commit(setMaskKind(MASK, 'shape'));
    store.commit(deleteMask(MASK));
    store.commit(moveMask(MASK, 0));
    store.commit(setMaskWay(MASK, 'add'));
    expect(project()).toBe(before);
    store.commit(addMask(EFFECT, 'shape', MASK));
    store.commit(setMaskSetting(effect().masks[0]!, 'width', 1));
    const masked = project();
    store.commit(setMaskKind(MASK, 'shape'));
    store.commit(moveMask(MASK, 0));
    expect(project()).toBe(masked);
  });

  it('refuses a kind this version does not have', () => {
    const { store, effect } = withEffect();
    expect(store.commit(addMask(EFFECT, 'missing', MASK)).ok).toBe(false);
    expect(effect().masks).toEqual([]);
  });

  it('keeps its way, Invert, Feather, Strength, and its ID when its kind changes', () => {
    const { store, effect } = withEffect();
    store.commit(addMask(EFFECT, 'gradient', OTHER));
    store.commit(addMask(EFFECT, 'shape', MASK));
    store.commit(setMaskWay(MASK, 'subtract'));
    store.commit(setMaskInvert(MASK, true));
    store.commit(setMaskAmount(MASK, 'feather', 0.4));
    store.commit(setMaskAmount(MASK, 'strength', 0.6));
    store.commit(setMaskKind(MASK, 'brightness'));
    expect(editText(store.getState().undoStack.at(-1)!.label)).toBe(
      'Change mask',
    );
    expect(effect().masks[1]).toEqual({
      id: MASK,
      definitionId: 'brightness',
      definitionVersion: 1,
      way: 'subtract',
      invert: true,
      feather: 0.4,
      strength: 0.6,
      parameters: { threshold: 0.5, softness: 0.1 },
    });
  });

  it('loses what drove the old kind settings when its kind changes; Undo brings it back', () => {
    const { store, driven } = withDrivenMask();
    const before = driven();
    expect(before).toEqual({
      reactions: ['width', 'feather'],
      lanes: ['center-x', 'strength', 'invert'],
    });
    store.commit(setMaskKind(MASK, 'brightness'));
    expect(driven()).toEqual({
      reactions: ['feather'],
      lanes: ['strength', 'invert'],
    });
    store.undo();
    expect(driven()).toEqual(before);
  });

  it('goes with everything that drove it when deleted; Undo brings it back', () => {
    const { store, driven, effect, project } = withDrivenMask();
    const before = project();
    const result = store.commit(deleteMask(MASK));
    expect(result.ok).toBe(true);
    expect(effect().masks).toEqual([]);
    expect(driven()).toEqual({ reactions: [], lanes: [] });
    expect(editText(store.getState().undoStack.at(-1)!.label)).toBe(
      'Delete mask',
    );
    store.undo();
    expect(project()).toEqual(before);
  });

  it('goes with its effect, and what drove it too', () => {
    const { store, driven, layer } = withDrivenMask();
    store.commit(deleteEffect(EFFECT));
    expect(layer().effects).toEqual([]);
    expect(driven()).toEqual({ reactions: [], lanes: [] });
  });

  it('goes with its layer, and its lanes too', () => {
    const { store, scene, layer } = withDrivenMask();
    expect(layerOwners(layer())).toContain(MASK);
    store.commit(deleteLayer(layer().id));
    expect(scene().timeline.lanes).toEqual([]);
  });

  it('takes a setting of its kind, and refuses what the kind does not take', () => {
    const { store, mask } = withEffect();
    store.commit(addMask(EFFECT, 'shape', MASK));
    const shape = mask()!;
    expect(store.commit(setMaskSetting(shape, 'width', 1.5)).ok).toBe(true);
    expect(store.commit(setMaskSetting(shape, 'shape', 'rectangle')).ok).toBe(
      true,
    );
    expect(mask()?.parameters).toMatchObject({
      width: 1.5,
      shape: 'rectangle',
    });
    for (const [key, value] of [
      ['width', 3],
      ['shape', 'star'],
      ['threshold', 0.5],
    ] as const) {
      expect(store.commit(setMaskSetting(shape, key, value)).ok).toBe(false);
    }
    expect(mask()?.parameters).toMatchObject({
      width: 1.5,
      shape: 'rectangle',
    });
  });

  it('refuses a Feather or a Strength outside 0 to 100%', () => {
    const { store, mask } = withEffect();
    store.commit(addMask(EFFECT, 'shape', MASK));
    expect(store.commit(setMaskAmount(MASK, 'feather', 1.01)).ok).toBe(false);
    expect(store.commit(setMaskAmount(MASK, 'strength', -1)).ok).toBe(false);
    expect(mask()).toMatchObject({ feather: 0, strength: 1 });
  });

  it('changes nothing when the mask is not there', () => {
    const { store, project } = withEffect();
    const before = project();
    store.commit(setMaskInvert(MASK, true));
    store.commit(setMaskAmount(MASK, 'feather', 0.5));
    store.commit(
      setMaskSetting({ id: MASK, definitionId: 'shape' }, 'width', 1),
    );
    expect(project()).toBe(before);
  });

  it.each([
    [setMaskInvert(MASK, true), 'Invert mask'],
    [setMaskInvert(MASK, false), 'Turn mask invert off'],
    [setMaskAmount(MASK, 'feather', 0.2), 'Change mask feather'],
    [setMaskAmount(MASK, 'strength', 0.2), 'Change mask strength'],
    [setMaskWay(MASK, 'add'), 'Change mask way'],
    [moveMask(MASK, 1), 'Move mask'],
    [
      setMaskSetting({ id: MASK, definitionId: 'shape' }, 'center-x', 0),
      'Change center X',
    ],
    [
      setMaskSetting({ id: MASK, definitionId: 'shape' }, 'missing', 0),
      'Change mask setting',
    ],
    [
      setMaskSetting({ id: MASK, definitionId: 'missing' }, 'width', 0),
      'Change mask setting',
    ],
  ])('names its Undo step', (edit, name) => {
    expect(editText(edit.label)).toBe(name);
  });

  it('names a mask setting in a label, and reads it back', () => {
    expect(maskSettingLabel('shape', 'width')).toBe('mask.setting/shape/width');
    expect(labeledMaskSetting('mask.setting/shape/width')).toEqual({
      definitionId: 'shape',
      key: 'width',
    });
    expect(labeledMaskSetting('mask.setting/')).toEqual({
      definitionId: '',
      key: '',
    });
    expect(labeledMaskSetting('effect.setting/shape/width')).toBeUndefined();
  });

  it('is copied under a new ID with its effect, its layer, and its scene', () => {
    const { store, project, scene, layer } = withEffect();
    store.commit(addMask(EFFECT, 'shape', MASK));
    store.commit(setMaskAmount(MASK, 'feather', 0.3));
    const ids = sequentialIds(800);
    store.commit(duplicateEffect(EFFECT, id(504) as EffectId, ids));
    store.commit(duplicateLayer(layer().id, ids));
    store.commit(duplicateScene(scene().id, ids));
    const masks = project().scenes.flatMap((entry) =>
      entry.layers.flatMap((each) => layerMasks(each).map(({ mask }) => mask)),
    );
    expect(masks).toHaveLength(8);
    expect(new Set(masks.map((mask) => mask.id)).size).toBe(8);
    for (const mask of masks) {
      expect({ ...mask, id: MASK }).toEqual(masks[0]);
    }
  });

  it('keeps the reactions of a copied layer on the copied mask', () => {
    const { store, scene, layer } = withDrivenMask();
    store.commit(duplicateLayer(layer().id, sequentialIds(800)));
    const copy = scene().layers[1]!;
    const copied = copy.effects[0]!.masks[0]!.id;
    expect(copied).not.toBe(MASK);
    expect(copy.reactions.map((reaction) => reaction.target.owner)).toEqual([
      copied,
      copied,
    ]);
  });
});

describe('what drives a mask', () => {
  it('offers its numbers to reactions: its kind numbers, Feather, Strength', () => {
    const { layer } = withDrivenMask();
    expect(maskParameters('shape').map((spec) => spec.key)).toEqual([
      'center-x',
      'center-y',
      'width',
      'height',
      'rotation',
      'feather',
      'strength',
    ]);
    expect(reactiveSettings(layer()).get(MASK)).toEqual(
      maskParameters('shape'),
    );
    expect(maskParameters('missing').map((spec) => spec.key)).toEqual([
      'feather',
      'strength',
    ]);
    const [x, , , , rotation, feather] = maskParameters('shape');
    expect(x).toMatchObject({ scale: 100, range: { min: 0, max: 1 } });
    expect(rotation).toMatchObject({ scale: 1, boundary: 'clamp' });
    expect(labelText(feather!.label)).toBe('Feather (%)');
  });

  it('refuses a reaction on a setting the mask does not have', () => {
    const { store, layer } = withDrivenMask();
    const reaction = newReaction(
      id(650) as ReactionId,
      { owner: MASK, key: 'threshold' },
      null,
    );
    expect(store.commit(addReaction(layer().id, reaction)).ok).toBe(false);
  });

  it('offers its numbers and Invert to controllers', () => {
    const { layer } = withDrivenMask();
    const targets = layerTargets(layer()).filter(
      (spec) => 'owner' in spec.target && spec.target.owner === MASK,
    );
    expect(
      targets.map((spec) => [
        spec.target.kind,
        'key' in spec.target && spec.target.key,
        labelText(spec.label),
      ]),
    ).toEqual([
      ['setting', 'center-x', 'Center X (%)'],
      ['setting', 'center-y', 'Center Y (%)'],
      ['setting', 'width', 'Width (%)'],
      ['setting', 'height', 'Height (%)'],
      ['setting', 'rotation', 'Rotation (°)'],
      ['setting', 'feather', 'Feather (%)'],
      ['setting', 'strength', 'Strength (%)'],
      ['switch', 'invert', 'Invert'],
    ]);
  });

  it('offers its numbers and Invert to the Timeline, right after its effect', () => {
    const { layer } = withDrivenMask();
    const groups = layerGroups(layer());
    expect(groups.map((group) => group.kind)).toEqual([
      'layer',
      'source',
      'effect',
      'mask',
    ]);
    const group = groups[3]!;
    expect(group).toMatchObject({
      owner: MASK,
      definitionId: 'color.adjustment',
    });
    expect(
      group.targets.map((target) => [target.key, target.kind.type]),
    ).toEqual([
      ['center-x', 'number'],
      ['center-y', 'number'],
      ['width', 'number'],
      ['height', 'number'],
      ['rotation', 'number'],
      ['feather', 'number'],
      ['strength', 'number'],
      ['invert', 'switch'],
    ]);
  });

  it('gives its saved values by owner and key', () => {
    const { store, project, layer } = withDrivenMask();
    expect(settingValue(layer(), MASK, 'invert')).toBe(false);
    store.commit(setMaskInvert(MASK, true));
    store.commit(setMaskAmount(MASK, 'feather', 0.25));
    const value = (key: string) => settingValue(layer(), MASK, key);
    expect(value('invert')).toBe(true);
    expect(value('feather')).toBe(0.25);
    expect(value('strength')).toBe(1);
    expect(value('width')).toBe(0.5);
    expect(value('shape')).toBe('ellipse');
    expect(value('missing')).toBeUndefined();
    expect(settingValue(layer(), OTHER, 'feather')).toBeUndefined();
    const saved = (kind: 'switch' | 'setting', key: string) =>
      savedValue(project(), { kind, owner: MASK, key });
    expect(saved('switch', 'invert')).toBe(1);
    expect(saved('switch', 'width')).toBeUndefined();
    expect(saved('switch', 'missing')).toBeUndefined();
    expect(saved('setting', 'feather')).toBe(0.25);
  });
});

const THIRD = id(505) as MaskId;

function withThree() {
  const made = withEffect();
  made.store.commit(addMask(EFFECT, 'shape', MASK));
  made.store.commit(addMask(EFFECT, 'brightness', OTHER));
  made.store.commit(addMask(EFFECT, 'gradient', THIRD));
  const list = () =>
    made.effect().masks.map((mask) => [mask.definitionId, mask.way]);
  return { ...made, list };
}

describe('a list of masks', () => {
  it('adds each new mask at the end with the way Add; the first is the base', () => {
    const { list } = withThree();
    expect(list()).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'add'],
      ['gradient', 'add'],
    ]);
  });

  it('sets the way of a mask below the first, and refuses another on the first', () => {
    const { store, list } = withThree();
    expect(store.commit(setMaskWay(OTHER, 'subtract')).ok).toBe(true);
    expect(store.commit(setMaskWay(MASK, 'add')).ok).toBe(false);
    expect(list()).toEqual([
      ['shape', 'intersect'],
      ['brightness', 'subtract'],
      ['gradient', 'add'],
    ]);
  });

  it('moves a mask; one that lands first becomes the base and pushes the old first down as Add', () => {
    const { store, list, project } = withThree();
    store.commit(setMaskWay(THIRD, 'subtract'));
    const before = project();
    store.commit(moveMask(THIRD, 0));
    expect(list()).toEqual([
      ['gradient', 'intersect'],
      ['shape', 'add'],
      ['brightness', 'add'],
    ]);
    store.undo();
    expect(project()).toEqual(before);
    store.commit(moveMask(MASK, 9));
    expect(list()).toEqual([
      ['brightness', 'intersect'],
      ['gradient', 'subtract'],
      ['shape', 'add'],
    ]);
  });

  it('makes the next mask the base when the first is deleted', () => {
    const { store, list } = withThree();
    store.commit(setMaskWay(OTHER, 'subtract'));
    store.commit(deleteMask(MASK));
    expect(list()).toEqual([
      ['brightness', 'intersect'],
      ['gradient', 'add'],
    ]);
  });

  it('names each mask by its kind, and the second of a kind with a number', () => {
    const { store, layer } = withThree();
    store.commit(addMask(EFFECT, 'shape', id(506) as MaskId));
    expect(layerMasks(layer()).map(maskPart)).toEqual([
      'Color adjustment · Shape mask',
      'Color adjustment · Brightness mask',
      'Color adjustment · Gradient mask',
      'Color adjustment · Shape mask 2',
    ]);
  });
});

const OWN = id(510) as MaskId;

describe('the masks of a layer', () => {
  it('are none on a new layer: the whole layer shows', () => {
    expect(withEffect().layer().masks).toEqual([]);
  });

  it('take the same edits as an effect’s', () => {
    const { store, layer } = withEffect();
    expect(store.commit(addMask(layer().id, 'shape', OWN)).ok).toBe(true);
    store.commit(addMask(layer().id, 'brightness', MASK));
    store.commit(setMaskWay(MASK, 'subtract'));
    store.commit(setMaskAmount(OWN, 'feather', 0.5));
    store.commit(moveMask(MASK, 0));
    expect(
      layer().masks.map((mask) => [mask.definitionId, mask.way, mask.feather]),
    ).toEqual([
      ['brightness', 'intersect', 0],
      ['shape', 'add', 0.5],
    ]);
    store.commit(deleteMask(MASK));
    expect(layer().masks.map((mask) => mask.id)).toEqual([OWN]);
  });

  it('are named after their kind alone, and come after the effects', () => {
    const { store, layer } = withEffect();
    store.commit(addMask(EFFECT, 'shape', MASK));
    store.commit(addMask(layer().id, 'shape', OWN));
    expect(layerMasks(layer()).map(maskPart)).toEqual([
      'Color adjustment · Shape mask',
      'Shape mask',
    ]);
    expect(layerOwners(layer()).slice(-2)).toEqual([MASK, OWN]);
    expect(reactiveSettings(layer()).get(OWN)).toEqual(maskParameters('shape'));
    const groups = layerGroups(layer());
    expect(groups.map((group) => [group.kind, group.mask])).toEqual([
      ['layer', undefined],
      ['source', undefined],
      ['effect', undefined],
      ['mask', 'Shape mask'],
      ['mask', 'Shape mask'],
    ]);
    expect(groups[4]).toMatchObject({ owner: OWN, definitionId: undefined });
    const bound = layerTargets(layer()).find(
      (spec) => 'owner' in spec.target && spec.target.owner === OWN,
    );
    expect(bound?.part).toBe('Shape mask');
  });

  it('are copied under new IDs with the layer and the scene', () => {
    const { store, project, scene, layer } = withEffect();
    store.commit(addMask(layer().id, 'shape', OWN));
    store.commit(duplicateLayer(layer().id, sequentialIds(800)));
    store.commit(duplicateScene(scene().id, sequentialIds(900)));
    const own = project().scenes.flatMap((entry) =>
      entry.layers.flatMap((each) => each.masks),
    );
    expect(own).toHaveLength(4);
    expect(new Set(own.map((mask) => mask.id)).size).toBe(4);
  });

  it('go with their layer, and what drove them too', () => {
    const { store, scene, layer } = withEffect();
    store.commit(addMask(layer().id, 'shape', OWN));
    store.commit(
      addPoint(
        scene().id,
        { owner: OWN, key: 'width' },
        { id: id(720) as PointId, beat: 0, value: 0.3 },
      ),
    );
    store.commit(deleteLayer(layer().id));
    expect(scene().timeline.lanes).toEqual([]);
  });
});
