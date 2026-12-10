import { settings } from './test-effects';
import { gradientOf } from './test-sources';
import { defaultsOf, newEffect } from './effects';
import { describe, expect, it } from 'vitest';
import type { GradientParameters } from './definitions/gradient';
import {
  addGradientStop,
  addLayer,
  deleteLayer,
  layerStanding,
  moveLayer,
  moveLayerTo,
  moveWithin,
  setSolidAlpha,
  setSolidColor,
  uniqueName,
  editLabelSchema,
  removeGradientStop,
  setGradientParameter,
  setGradientStopAlpha,
  setGradientStopColor,
  setGradientStopPosition,
  setLayerSetting,
  type Edit,
} from './edits';
import {
  addEffect,
  copyEffectTo,
  deleteEffect,
  duplicateEffect,
  effectStanding,
  moveEffect,
  moveEffectTo,
  placeEffect,
  resetEffect,
  setEffectParameter,
  setEffectBypassed,
} from './effect-edits';
import { addReaction, newReaction } from './audio-edits';
import { addScene, duplicateLayer } from './scene-edits';
import type { ReactionId } from './definitions/audio';
import { createNewProject } from './new-project';
import { newGeneratedSource } from './sources';
import {
  parseProject,
  type EffectId,
  type LayerId,
  type MaskId,
  type SceneId,
  type SourceId,
} from './project';
import { newMask } from './masks';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';
import { stopId, type Gradient } from './values';

const UNKNOWN = '00000000-0000-4000-8000-999999999999';

function setup(stops?: Gradient) {
  const project = createNewProject(sequentialIds());
  const first = project.scenes[0]!.layers[0]!;
  const store = createProjectStore(project);
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  const parameters = () => gradientOf(layer().source);
  const sourceId = first.source.id;
  if (stops) {
    for (let i = 2; i < stops.length; i++) {
      store.commit(addGradientStop(sourceId, stopId('s1')));
    }
    stops.forEach((stop, i) => {
      const [r, g, b, a] = stop.color;
      const at = parameters().stops[i]!.id;
      store.commit(setGradientStopPosition(sourceId, at, stop.position));
      store.commit(setGradientStopColor(sourceId, at, [r, g, b]));
      store.commit(setGradientStopAlpha(sourceId, at, a));
    });
  }
  const apply = (edit: Edit) => store.commit(edit);
  return { store, layerId: first.id, sourceId, layer, parameters, apply };
}

const positions = (stops: Gradient) => stops.map((stop) => stop.position);

describe('layer edits', () => {
  it('sets the opacity', () => {
    const { layerId, layer, apply } = setup();
    const edit = setLayerSetting(layerId, 'opacity', 0.25);
    expect(edit.label).toBe('layer.opacity');
    expect(apply(edit)).toEqual({ ok: true });
    expect(layer().opacity).toBe(0.25);
  });

  it('sets the visibility', () => {
    const { layerId, layer, apply } = setup();
    const edit = setLayerSetting(layerId, 'visible', false);
    expect(edit.label).toBe('layer.visible');
    apply(edit);
    expect(layer().visible).toBe(false);
  });

  it('changes nothing for a layer that is not in the project', () => {
    const { store, apply } = setup();
    apply(setLayerSetting(UNKNOWN as LayerId, 'opacity', 0.25));
    apply(setLayerSetting(UNKNOWN as LayerId, 'visible', false));
    expect(store.getState().revision).toBe(0);
  });
});

describe('gradient parameter edits', () => {
  const cases: [Exclude<keyof GradientParameters, 'stops'>, unknown][] = [
    ['type', 'radial'],
    ['angle', 45],
    ['center', [0.25, 0.75]],
    ['radius', 1.5],
    ['repeat', 'mirror'],
  ];
  it.each(cases)('sets %s, labeled by the parameter', (key, value) => {
    const { sourceId, parameters, apply } = setup();
    const edit = setGradientParameter(sourceId, key, value as never);
    expect(edit.label).toBe(`gradient.${key}`);
    expect(apply(edit)).toEqual({ ok: true });
    expect(parameters()[key]).toEqual(value);
  });

  it('changes nothing for a source that is not in the project', () => {
    const { store, apply } = setup();
    apply(setGradientParameter(UNKNOWN as SourceId, 'angle', 45));
    expect(store.getState().revision).toBe(0);
  });
});

describe('gradient stop edits', () => {
  const three: Gradient = [
    { id: stopId('s1'), position: 0, color: [1, 0, 0, 1] },
    { id: stopId('s3'), position: 0.5, color: [0, 1, 0, 1] },
    { id: stopId('s2'), position: 1, color: [0, 0, 1, 0.5] },
  ];
  const [first, middle, last] = three as [
    Gradient[number],
    Gradient[number],
    Gradient[number],
  ];

  it('the test setup builds the stops it is given', () => {
    expect(setup(three).parameters().stops).toEqual(three);
  });

  it('sets a stop color and keeps its alpha', () => {
    const { sourceId, parameters, apply } = setup(three);
    const edit = setGradientStopColor(sourceId, last.id, [0.2, 0.4, 0.6]);
    expect(edit.label).toBe('gradient.stop.color');
    apply(edit);
    expect(parameters().stops[2]).toEqual({
      id: last.id,
      position: 1,
      color: [0.2, 0.4, 0.6, 0.5],
    });
  });

  it('sets a stop alpha and keeps its color', () => {
    const { sourceId, parameters, apply } = setup(three);
    const edit = setGradientStopAlpha(sourceId, first.id, 0.25);
    expect(edit.label).toBe('gradient.stop.alpha');
    apply(edit);
    expect(parameters().stops[0]!.color).toEqual([1, 0, 0, 0.25]);
  });

  it('sets a stop position in place when the order still holds', () => {
    const { sourceId, parameters, apply } = setup(three);
    const edit = setGradientStopPosition(sourceId, middle.id, 0.75);
    expect(edit.label).toBe('gradient.stop.position');
    apply(edit);
    expect(parameters().stops).toEqual([
      first,
      { ...middle, position: 0.75 },
      last,
    ]);
  });

  it('moves a stop later in the list when its position passes a neighbor', () => {
    const { sourceId, parameters, apply } = setup([
      first,
      middle,
      { ...last, position: 0.8 },
    ]);
    apply(setGradientStopPosition(sourceId, first.id, 0.9));
    expect(parameters().stops).toEqual([
      middle,
      { ...last, position: 0.8 },
      { ...first, position: 0.9 },
    ]);
  });

  it('moves a stop earlier in the list when its position passes a neighbor', () => {
    const { sourceId, parameters, apply } = setup(three);
    apply(setGradientStopPosition(sourceId, last.id, 0.25));
    expect(parameters().stops).toEqual([
      first,
      { ...last, position: 0.25 },
      middle,
    ]);
  });

  it('puts a moved stop after the stops already at that position', () => {
    const { sourceId, parameters, apply } = setup(three);
    apply(setGradientStopPosition(sourceId, first.id, 0.5));
    expect(parameters().stops.map((stop) => stop.id)).toEqual([
      middle.id,
      first.id,
      last.id,
    ]);
  });

  it('a moved stop is one Undo entry', () => {
    const { store, sourceId, parameters, apply } = setup(three);
    const before = store.getState().undoStack.length;
    apply(setGradientStopPosition(sourceId, last.id, 0.25));
    expect(store.getState().undoStack).toHaveLength(before + 1);
    store.undo();
    expect(parameters().stops).toEqual(three);
  });

  it('refuses a position outside 0 to 1', () => {
    const { sourceId, parameters, apply } = setup(three);
    const edit = setGradientStopPosition(sourceId, middle.id, 1.5);
    expect(apply(edit).ok).toBe(false);
    expect(parameters().stops).toEqual(three);
  });

  it('adds a stop halfway to the next one, in the color between theirs, with a new ID', () => {
    const { sourceId, parameters, apply } = setup(three);
    const edit = addGradientStop(sourceId, middle.id);
    expect(edit.label).toBe('gradient.stop.add');
    apply(edit);
    expect(parameters().stops).toEqual([
      first,
      middle,
      { id: 's4', position: 0.75, color: [0, 0.5, 0.5, 0.75] },
      last,
    ]);
  });

  it('mixes each channel with the same channel of the next stop', () => {
    const { sourceId, parameters, apply } = setup(three);
    apply(addGradientStop(sourceId, first.id));
    expect(parameters().stops[1]!.color).toEqual([0.5, 0.5, 0, 1]);
  });

  it('adds a stop after the last one halfway back to the one before', () => {
    const { sourceId, parameters, apply } = setup(three);
    apply(addGradientStop(sourceId, last.id));
    expect(parameters().stops.map((stop) => [stop.id, stop.position])).toEqual([
      ['s1', 0],
      ['s3', 0.5],
      ['s4', 0.75],
      ['s2', 1],
    ]);
  });

  it('refuses a seventeenth stop', () => {
    const { sourceId, parameters, apply } = setup();
    for (let count = 2; count < 16; count++) {
      expect(apply(addGradientStop(sourceId, stopId('s1'))).ok).toBe(true);
    }
    expect(apply(addGradientStop(sourceId, stopId('s1'))).ok).toBe(false);
    expect(parameters().stops).toHaveLength(16);
    expect(positions(parameters().stops)).toEqual(
      [...positions(parameters().stops)].sort((a, b) => a - b),
    );
  });

  it('removes a stop', () => {
    const { sourceId, parameters, apply } = setup(three);
    const edit = removeGradientStop(sourceId, middle.id);
    expect(edit.label).toBe('gradient.stop.remove');
    apply(edit);
    expect(parameters().stops).toEqual([first, last]);
  });

  it('refuses to go below two stops', () => {
    const { sourceId, parameters, apply } = setup();
    expect(apply(removeGradientStop(sourceId, stopId('s1'))).ok).toBe(false);
    expect(parameters().stops).toHaveLength(2);
  });

  it('refuses two stops with one ID', () => {
    const { store } = setup();
    const saved = JSON.parse(JSON.stringify(store.getState().project)) as {
      scenes: {
        layers: { source: { parameters: { stops: { id: string }[] } } }[];
      }[];
    };
    saved.scenes[0]!.layers[0]!.source.parameters.stops[1]!.id = 's1';
    expect(parseProject(saved).ok).toBe(false);
  });

  it('changes nothing for a stop or a source that does not exist', () => {
    const { store, sourceId, apply } = setup();
    const unknown = UNKNOWN as SourceId;
    const gone = stopId('s9');
    const one = stopId('s1');
    apply(setGradientStopPosition(sourceId, gone, 0.5));
    apply(setGradientStopColor(sourceId, gone, [0, 0, 0]));
    apply(setGradientStopAlpha(sourceId, gone, 0.5));
    apply(removeGradientStop(sourceId, gone));
    apply(addGradientStop(sourceId, gone));
    apply(setGradientStopPosition(unknown, one, 0.5));
    apply(setGradientStopColor(unknown, one, [0.5, 0, 0]));
    apply(setGradientStopAlpha(unknown, one, 0.5));
    apply(removeGradientStop(unknown, one));
    apply(addGradientStop(unknown, one));
    expect(store.getState().revision).toBe(0);
  });
});

describe('effect edits', () => {
  const EFFECT = '00000000-0000-4000-8000-0000000000e1' as EffectId;

  function withEffect() {
    const context = setup();
    context.apply(addEffect(context.layerId, 'color.adjustment', EFFECT));
    const effect = () => context.layer().effects[0]!;
    return { ...context, effect };
  }

  it('refuses an effect this version does not have', () => {
    const { store, layer, apply } = setup();
    const made = apply(addEffect(layer().id, 'color.plasma', EFFECT));
    expect(made.ok).toBe(false);
    expect(layer().effects).toEqual([]);
    expect(store.getState().revision).toBe(0);
  });

  it('adds a Cut with one Shape mask at its defaults, under a new ID', () => {
    const { layerId, layer, apply } = setup();
    const mask = '00000000-0000-4000-8000-0000000000f1' as MaskId;
    expect(apply(addEffect(layerId, 'mask.cut', EFFECT, () => mask))).toEqual({
      ok: true,
    });
    expect(layer().effects[0]!.masks).toEqual([newMask('shape', mask)]);
  });

  it('never makes a Cut without the IDs of its masks', () => {
    expect(() => newEffect('mask.cut', EFFECT)).toThrow(
      'This effect starts with masks or a ramp: it needs new IDs.',
    );
  });

  it('adds a neutral, active Color adjustment at the end of the chain', () => {
    const { layerId, layer, apply } = setup();
    const edit = addEffect(layerId, 'color.adjustment', EFFECT);
    expect(edit.label).toBe('effect.add');
    expect(apply(edit)).toEqual({ ok: true });
    const second = '00000000-0000-4000-8000-0000000000e2' as EffectId;
    apply(addEffect(layerId, 'color.adjustment', second));
    expect(layer().effects).toEqual([
      {
        id: EFFECT,
        definitionId: 'color.adjustment',
        definitionVersion: 1,
        bypassed: false,
        parameters: defaultsOf({ definitionId: 'color.adjustment' }),
        masks: [],
      },
      expect.objectContaining({ id: second }),
    ]);
  });

  it('an added effect is one Undo entry', () => {
    const { store, layer } = withEffect();
    expect(store.getState().undoStack).toHaveLength(1);
    store.undo();
    expect(layer().effects).toEqual([]);
  });

  it('refuses an effect ID already in the project', () => {
    const { layerId, sourceId, layer, apply } = setup();
    expect(
      apply(addEffect(layerId, 'color.adjustment', sourceId as never)).ok,
    ).toBe(false);
    expect(layer().effects).toEqual([]);
  });

  it('turns bypass on and off, labeled by the direction', () => {
    const { effect, apply } = withEffect();
    const on = setEffectBypassed(EFFECT, true);
    expect(on.label).toBe('effect.bypass.on');
    apply(on);
    expect(effect().bypassed).toBe(true);
    const off = setEffectBypassed(EFFECT, false);
    expect(off.label).toBe('effect.bypass.off');
    apply(off);
    expect(effect().bypassed).toBe(false);
  });

  it.each([
    ['brightness', 0.3],
    ['contrast', -0.4],
    ['saturation', -1],
    ['gamma', 2.2],
    ['amount', 0.5],
  ] as const)('sets %s, labeled by the setting', (key, value) => {
    const { effect, apply } = withEffect();
    const edit = setEffectParameter(effect(), key, value);
    expect(edit.label).toBe(`effect.setting/color.adjustment/${key}`);
    expect(apply(edit)).toEqual({ ok: true });
    expect(settings(effect())[key]).toBe(value);
  });

  it('refuses a setting outside its range', () => {
    const { effect, apply } = withEffect();
    expect(apply(setEffectParameter(effect(), 'gamma', 6)).ok).toBe(false);
    expect(settings(effect()).gamma).toBe(1);
  });

  it('changes nothing for a layer or an effect that is not in the project', () => {
    const { store, apply } = withEffect();
    const unknown = UNKNOWN as EffectId;
    apply(addEffect(UNKNOWN as LayerId, 'color.adjustment', unknown));
    apply(setEffectBypassed(unknown, true));
    apply(
      setEffectParameter(
        { id: unknown, definitionId: 'color.adjustment' },
        'brightness',
        0.5,
      ),
    );
    expect(store.getState().revision).toBe(1);
  });
});

describe('effect chain actions', () => {
  const ids = ['e1', 'e2', 'e3'].map(
    (_, i) => `00000000-0000-4000-8000-0000000000e${String(i + 1)}` as EffectId,
  );
  const [e1, e2, e3] = ids as [EffectId, EffectId, EffectId];
  const COPY = '00000000-0000-4000-8000-0000000000c1' as EffectId;

  function chain() {
    const context = setup();
    ids.forEach((id, i) => {
      context.apply(addEffect(context.layerId, 'color.adjustment', id));
      context.apply(
        setEffectParameter(
          { id, definitionId: 'color.adjustment' },
          'brightness',
          (i + 1) / 10,
        ),
      );
    });
    const order = () => context.layer().effects.map((effect) => effect.id);
    return { ...context, order };
  }

  it('deletes an effect, as one Undo entry', () => {
    const { store, order, apply } = chain();
    const edit = deleteEffect(e2);
    expect(edit.label).toBe('effect.delete');
    apply(edit);
    expect(order()).toEqual([e1, e3]);
    store.undo();
    expect(order()).toEqual([e1, e2, e3]);
  });

  it('duplicates an effect right after it, with its settings and bypass', () => {
    const { layer, order, apply } = chain();
    apply(setEffectBypassed(e1, true));
    const edit = duplicateEffect(e1, COPY, sequentialIds(900));
    expect(edit.label).toBe('effect.duplicate');
    apply(edit);
    expect(order()).toEqual([e1, COPY, e2, e3]);
    const [original, copy] = layer().effects;
    expect(copy).toEqual({ ...original, id: COPY });
  });

  it('refuses a duplicate ID already in the project', () => {
    const { order, apply } = chain();
    expect(apply(duplicateEffect(e1, e3, sequentialIds(900))).ok).toBe(false);
    expect(order()).toEqual([e1, e2, e3]);
  });

  it('resets the settings to the defaults and keeps bypass', () => {
    const { layer, apply } = chain();
    apply(setEffectBypassed(e2, true));
    const edit = resetEffect(e2);
    expect(edit.label).toBe('effect.reset');
    apply(edit);
    expect(layer().effects[1]).toMatchObject({
      id: e2,
      bypassed: true,
      parameters: defaultsOf({ definitionId: 'color.adjustment' }),
      masks: [],
    });
  });

  it.each([
    ['earlier', e2, [e2, e1, e3]],
    ['later', e2, [e1, e3, e2]],
    ['first', e3, [e3, e1, e2]],
    ['last', e1, [e2, e3, e1]],
  ] as const)('moves an effect %s, labeled as a move', (place, id, after) => {
    const { order, apply } = chain();
    const edit = moveEffect(id, place);
    expect(edit.label).toBe('effect.move');
    apply(edit);
    expect(order()).toEqual(after);
  });

  it.each([
    ['earlier', 'e1'],
    ['first', 'e1'],
    ['later', 'e3'],
    ['last', 'e3'],
  ] as const)('moving %s at the boundary changes nothing', (place, name) => {
    const { store, order, apply } = chain();
    const before = store.getState().revision;
    apply(moveEffect(name === 'e1' ? e1 : e3, place));
    expect(order()).toEqual([e1, e2, e3]);
    expect(store.getState().revision).toBe(before);
  });

  it('moves an effect to a place of its chain, labeled as a move', () => {
    const { store, order, apply } = chain();
    const edit = moveEffectTo(e1, 2);
    expect(edit.label).toBe('effect.move');
    apply(edit);
    expect(order()).toEqual([e2, e3, e1]);
    apply(moveEffectTo(e1, 0));
    expect(order()).toEqual([e1, e2, e3]);
    const before = store.getState().revision;
    apply(moveEffectTo(e2, 1));
    expect(store.getState().revision).toBe(before);
  });

  const OTHER = '00000000-0000-4000-8000-0000000000b1' as LayerId;
  const REACTION = '00000000-0000-4000-8000-0000000000d1' as ReactionId;

  function twoLayers() {
    const context = chain();
    const { store, apply, layerId } = context;
    const sceneId = store.getState().project.scenes[0]!.id;
    apply(
      addLayer(
        sceneId,
        OTHER,
        newGeneratedSource(
          'generated.solid-color',
          '00000000-0000-4000-8000-0000000000b2' as SourceId,
        ),
      ),
    );
    apply(
      addReaction(
        layerId,
        newReaction(REACTION, { owner: e2, key: 'brightness' }, null),
      ),
    );
    const other = () => store.getState().project.scenes[0]!.layers[1]!;
    return { ...context, other };
  }

  it('moves an effect to another layer, its reactions with it, in one Undo step', () => {
    const { store, layer, other, order, apply } = twoLayers();
    apply(addEffect(OTHER, 'color.adjustment', COPY));
    const edit = placeEffect(e2, { holder: OTHER, to: 0 });
    expect(edit.label).toBe('effect.move');
    expect(apply(edit)).toEqual({ ok: true });
    expect(order()).toEqual([e1, e3]);
    expect(other().effects.map((effect) => effect.id)).toEqual([e2, COPY]);
    expect(settings(other().effects[0]).brightness).toBe(0.2);
    expect(layer().reactions).toEqual([]);
    expect(other().reactions.map((reaction) => reaction.id)).toEqual([
      REACTION,
    ]);
    store.undo();
    expect(order()).toEqual([e1, e2, e3]);
    expect(layer().reactions).toHaveLength(1);
    expect(other().reactions).toEqual([]);
  });

  it('places an effect last in a layer when the place is past the end', () => {
    const { other, apply } = twoLayers();
    apply(placeEffect(e1, { holder: OTHER, to: 9 }));
    apply(placeEffect(e3, { holder: OTHER, to: 9 }));
    expect(other().effects.map((effect) => effect.id)).toEqual([e1, e3]);
  });

  it('places an effect within its own layer like a move there', () => {
    const { store, order, apply } = twoLayers();
    const layerId = store.getState().project.scenes[0]!.layers[0]!.id;
    apply(placeEffect(e1, { holder: layerId, to: 2 }));
    expect(order()).toEqual([e2, e3, e1]);
  });

  it('copies an effect to another layer: settings, bypass and mask, no reaction', () => {
    const { layer, other, order, apply } = twoLayers();
    apply(setEffectBypassed(e2, true));
    const edit = copyEffectTo(e2, COPY, sequentialIds(900), {
      holder: OTHER,
      to: 0,
    });
    expect(edit.label).toBe('effect.copy');
    expect(apply(edit)).toEqual({ ok: true });
    expect(order()).toEqual([e1, e2, e3]);
    expect(other().effects).toEqual([{ ...layer().effects[1], id: COPY }]);
    expect(other().reactions).toEqual([]);
    expect(layer().reactions).toHaveLength(1);
  });

  it('copies an effect inside its own layer, at the place asked', () => {
    const { layerId, order, apply } = twoLayers();
    apply(
      copyEffectTo(e3, COPY, sequentialIds(900), { holder: layerId, to: 0 }),
    );
    expect(order()).toEqual([COPY, e1, e2, e3]);
  });

  it('changes nothing when the layer to land in is not in the scene', () => {
    const { store, apply } = twoLayers();
    const before = store.getState().revision;
    const nowhere = { holder: UNKNOWN as LayerId, to: 0 };
    apply(placeEffect(e1, nowhere));
    apply(copyEffectTo(e1, COPY, sequentialIds(900), nowhere));
    apply(placeEffect(UNKNOWN as EffectId, { holder: OTHER, to: 0 }));
    expect(store.getState().revision).toBe(before);
  });

  it('changes nothing when the layer or scene to land in is in another scene', () => {
    const { store, apply } = chain();
    const ids = {
      scene: '00000000-0000-4000-8000-0000000000a2' as SceneId,
      layer: '00000000-0000-4000-8000-0000000000b2' as LayerId,
      source: '00000000-0000-4000-8000-0000000000f2' as SourceId,
    };
    apply(addScene(ids));
    const before = store.getState().revision;
    for (const holder of [ids.layer, ids.scene]) {
      apply(placeEffect(e1, { holder, to: 0 }));
      apply(copyEffectTo(e1, COPY, sequentialIds(900), { holder, to: 0 }));
    }
    expect(store.getState().revision).toBe(before);
  });

  it('changes nothing for an effect that is not in the project', () => {
    const { store, apply } = chain();
    const before = store.getState().revision;
    const unknown = UNKNOWN as EffectId;
    apply(deleteEffect(unknown));
    apply(duplicateEffect(unknown, COPY, sequentialIds(900)));
    apply(resetEffect(unknown));
    apply(moveEffect(unknown, 'first'));
    expect(store.getState().revision).toBe(before);
  });
});

describe('effectStanding', () => {
  it('says where an effect stands in its chain and whether it is at its defaults', () => {
    const effect = (id: string, brightness: number) => ({
      id: id as EffectId,
      definitionId: 'color.adjustment' as const,
      definitionVersion: 1 as const,
      bypassed: true,
      parameters: {
        ...defaultsOf({ definitionId: 'color.adjustment' }),
        brightness,
      },
      masks: [],
    });
    const chain = [effect('a', 0), effect('b', 0.5), effect('c', 0)];
    expect(effectStanding(chain, chain[0]!)).toEqual({
      first: true,
      last: false,
      atDefaults: true,
    });
    expect(effectStanding(chain, chain[1]!)).toEqual({
      first: false,
      last: false,
      atDefaults: false,
    });
    expect(effectStanding(chain, chain[2]!)).toMatchObject({ last: true });
    expect(effectStanding([chain[0]!], chain[0]!)).toMatchObject({
      first: true,
      last: true,
    });
  });
});

describe('edit labels', () => {
  it('accepts a known label and rejects anything else', () => {
    expect(editLabelSchema.safeParse('gradient.angle').success).toBe(true);
    expect(editLabelSchema.safeParse('gradient.shape').success).toBe(false);
  });
});

describe('layer stack edits', () => {
  const SCENE = () => setup().store.getState().project.scenes[0]!;
  const solid = (n: number) =>
    newGeneratedSource(
      'generated.solid-color',
      `00000000-0000-4000-8000-0000000005${String(n).padStart(2, '0')}` as SourceId,
    );
  const layerId = (n: number) =>
    `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}` as LayerId;

  function stacked() {
    const context = setup();
    const scene = context.store.getState().project.scenes[0]!;
    context.apply(addLayer(scene.id, layerId(2), solid(2)));
    context.apply(addLayer(scene.id, layerId(3), solid(3)));
    const names = () =>
      context.store.getState().project.scenes[0]!.layers.map((l) => l.name);
    const stack = () => context.store.getState().project.scenes[0]!.layers;
    return { ...context, sceneId: scene.id, names, stack };
  }

  it('adds a layer on top, visible, full opacity, Normal, no effects, with the next free name', () => {
    const { stack, names } = stacked();
    expect(names()).toEqual(['Layer 1', 'Layer 2', 'Layer 3']);
    expect(stack()[2]).toEqual({
      id: layerId(3),
      name: 'Layer 3',
      source: solid(3),
      effects: [],
      masks: [],
      opacity: 1,
      blend: 'normal',
      fit: 'fill',
      visible: true,
      reactions: [],
    });
  });

  it('labels Add layer and changes nothing for a scene that is not in the project', () => {
    const { store, apply } = setup();
    const edit = addLayer(UNKNOWN as never, layerId(2), solid(2));
    expect(edit.label).toBe('layer.add');
    apply(edit);
    expect(store.getState().revision).toBe(0);
    expect(SCENE().layers).toHaveLength(1);
  });

  it('deletes a layer and Undo brings it back in its place', () => {
    const { store, apply, stack } = stacked();
    apply(deleteLayer(layerId(2)));
    expect(stack().map((l) => l.id)).not.toContain(layerId(2));
    store.undo();
    expect(stack()[1]?.id).toBe(layerId(2));
  });

  it('duplicates a layer right above it with new IDs everywhere and its own name', () => {
    const { apply, stack, sourceId } = stacked();
    const ids = sequentialIds(700);
    apply(addEffect(stack()[0]!.id, 'color.adjustment', ids() as EffectId));
    apply(duplicateLayer(stack()[0]!.id, ids));
    const [original, copy] = stack();
    expect(copy?.name).toBe('Layer 1 copy');
    expect(copy?.id).not.toBe(original?.id);
    expect(copy?.source.id).not.toBe(sourceId);
    expect(copy?.source.parameters).toEqual(original?.source.parameters);
    expect(copy?.effects[0]?.id).not.toBe(original?.effects[0]?.id);
    expect(copy?.effects[0]?.parameters).toEqual(
      original?.effects[0]?.parameters,
    );
    apply(duplicateLayer(stack()[0]!.id, ids));
    expect(stack()[1]?.name).toBe('Layer 1 copy 2');
  });

  it('moves a layer up, down, to the top, and to the bottom, and stays put at the ends', () => {
    const { store, apply, names } = stacked();
    apply(moveLayer(layerId(2), 'up'));
    expect(names()).toEqual(['Layer 1', 'Layer 3', 'Layer 2']);
    apply(moveLayer(layerId(2), 'bottom'));
    expect(names()).toEqual(['Layer 2', 'Layer 1', 'Layer 3']);
    apply(moveLayer(layerId(2), 'top'));
    expect(names()).toEqual(['Layer 1', 'Layer 3', 'Layer 2']);
    apply(moveLayer(layerId(2), 'down'));
    expect(names()).toEqual(['Layer 1', 'Layer 2', 'Layer 3']);
    const before = store.getState().revision;
    apply(moveLayer(layerId(3), 'up'));
    apply(moveLayer(layerId(3), 'top'));
    expect(store.getState().revision).toBe(before);
  });

  it('moves a layer to a place of its stack, labeled as a move', () => {
    const { store, apply, names } = stacked();
    const edit = moveLayerTo(layerId(2), 2);
    expect(edit.label).toBe('layer.move');
    apply(edit);
    expect(names()).toEqual(['Layer 1', 'Layer 3', 'Layer 2']);
    apply(moveLayerTo(layerId(2), 0));
    expect(names()).toEqual(['Layer 2', 'Layer 1', 'Layer 3']);
    const before = store.getState().revision;
    apply(moveLayerTo(layerId(1), 1));
    expect(store.getState().revision).toBe(before);
  });

  it('says where a layer stands', () => {
    const { stack } = stacked();
    const layers = stack();
    expect(layerStanding(layers, layers[0]!)).toEqual({
      top: false,
      bottom: true,
    });
    expect(layerStanding(layers, layers[2]!)).toEqual({
      top: true,
      bottom: false,
    });
    expect(layerStanding(layers, layers[1]!)).toEqual({
      top: false,
      bottom: false,
    });
  });

  it('renames a layer and sets its blend mode; an empty name is refused', () => {
    const { apply, stack, store } = stacked();
    expect(apply(setLayerSetting(layerId(2), 'name', 'Video'))).toEqual({
      ok: true,
    });
    apply(setLayerSetting(layerId(2), 'blend', 'screen'));
    expect(stack()[1]).toMatchObject({ name: 'Video', blend: 'screen' });
    const before = store.getState().revision;
    expect(apply(setLayerSetting(layerId(2), 'name', '')).ok).toBe(false);
    expect(store.getState().revision).toBe(before);
  });

  it('names new layers after the stack size, skipping names in use', () => {
    expect(uniqueName('Layer 2', ['Layer 1'])).toBe('Layer 2');
    expect(uniqueName('Layer 2', ['Layer 2', 'Layer 2 2'])).toBe('Layer 2 3');
  });
});

describe('Solid color edits', () => {
  function withSolid() {
    const context = setup();
    const scene = context.store.getState().project.scenes[0]!;
    const source = newGeneratedSource(
      'generated.solid-color',
      '00000000-0000-4000-8000-000000000501' as SourceId,
    );
    context.apply(
      addLayer(
        scene.id,
        '00000000-0000-4000-8000-000000000101' as LayerId,
        source,
      ),
    );
    const color = () => {
      const top = context.store.getState().project.scenes[0]!.layers[1]!.source;
      return top.definitionId === 'generated.solid-color'
        ? top.parameters.color
        : undefined;
    };
    return { ...context, solidId: source.id, color };
  }

  it('starts opaque white', () => {
    expect(withSolid().color()).toEqual([1, 1, 1, 1]);
  });

  it('sets the color and keeps the alpha, then sets the alpha and keeps the color', () => {
    const { apply, solidId, color } = withSolid();
    expect(setSolidColor(solidId, [1, 0, 0]).label).toBe('solid.color');
    apply(setSolidColor(solidId, [1, 0, 0]));
    apply(setSolidAlpha(solidId, 0.5));
    expect(color()).toEqual([1, 0, 0, 0.5]);
  });

  it('does not touch a Gradient with the same edits, nor a Solid color with Gradient edits', () => {
    const { store, apply, solidId, sourceId } = withSolid();
    const before = store.getState().revision;
    apply(setSolidColor(sourceId, [1, 0, 0]));
    apply(setGradientParameter(solidId, 'angle', 45));
    expect(store.getState().revision).toBe(before);
  });
});

describe('moveWithin', () => {
  const moved = (from: number, to: number) => {
    const list = ['a', 'b', 'c', 'd'];
    moveWithin(list, from, to);
    return list.join('');
  };

  it('moves an item to a place, in either direction', () => {
    expect(moved(0, 2)).toBe('bcad');
    expect(moved(3, 1)).toBe('adbc');
    expect(moved(1, 2)).toBe('acbd');
  });

  it('stops at either end', () => {
    expect(moved(1, -5)).toBe('bacd');
    expect(moved(1, 9)).toBe('acdb');
    expect(moved(0, -1)).toBe('abcd');
    expect(moved(3, 4)).toBe('abcd');
  });

  it('changes nothing for an item not in the list', () => {
    expect(moved(-1, 0)).toBe('abcd');
    expect(moved(4, 0)).toBe('abcd');
  });
});
