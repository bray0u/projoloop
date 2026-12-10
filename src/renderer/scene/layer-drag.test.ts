import { describe, expect, it } from 'vitest';
import { addLayer } from '../../domain/edits';
import { newGeneratedSource } from '../../domain/sources';
import { addEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId, LayerId, SourceId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import {
  crossing,
  dropEdit,
  effectStop,
  layerStop,
  movedTo,
  panelDrop,
  sceneCrossing,
  type DragRow,
  type DropPlace,
} from './layer-drag';

describe('movedTo', () => {
  const ids = ['a', 'b', 'c'];
  it.each([
    ['a', 'c', true, 2],
    ['a', 'c', false, 1],
    ['c', 'a', false, 0],
    ['c', 'a', true, 1],
    ['b', 'c', true, 2],
  ] as const)(
    '%s beside %s (after: %s) goes to %i',
    (dragged, over, after, to) => {
      expect(movedTo(ids, dragged, over, after)).toBe(to);
    },
  );

  it.each([
    ['a', 'b', false],
    ['b', 'a', true],
    ['b', 'c', false],
    ['a', 'a', true],
    ['a', 'x', true],
    ['x', 'a', true],
  ] as const)(
    '%s beside %s (after: %s) moves nothing',
    (dragged, over, after) => {
      expect(movedTo(ids, dragged, over, after)).toBeUndefined();
    },
  );
});

function setup() {
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  const scene = project.scenes[0]!;
  const ids = sequentialIds(500);
  const layer = () => {
    store.commit(
      addLayer(
        scene.id,
        ids() as LayerId,
        newGeneratedSource('generated.solid-color', ids() as SourceId),
      ),
    );
  };
  layer();
  layer();
  const first = scene.layers[0]!.id;
  const effects = [ids(), ids(), ids()] as EffectId[];
  for (const id of effects) {
    store.commit(addEffect(first, 'color.adjustment', id));
  }
  const sceneNow = () => store.getState().project.scenes[0]!;
  const layers = () => sceneNow().layers;
  const names = () => layers().map((entry) => entry.name);
  const chain = () => layers()[0]!.effects.map((entry) => entry.id);
  const row = (n: number): DragRow => ({ kind: 'layer', id: layers()[n]!.id });
  const effect = (n: number, of = first): DragRow => ({
    kind: 'effect',
    id: effects[n]!,
    holder: of,
  });
  const COPY = ids() as EffectId;
  const drop = (
    dragged: DragRow,
    over: DropPlace,
    below: boolean,
    copy = false,
  ) => {
    const landed = panelDrop(sceneNow(), dragged, over, below, copy);
    if (!landed) return landed;
    const { edit } = dropEdit(landed, () => COPY);
    store.commit(edit);
    return edit;
  };
  const chainOf = (n: number) => layers()[n]!.effects.map((entry) => entry.id);
  const end = (n: number): DropPlace => ({
    kind: 'end',
    id: `end/${layers()[n]!.id}`,
    holder: layers()[n]!.id,
  });
  return {
    sceneNow,
    store,
    layers,
    names,
    chain,
    chainOf,
    row,
    effect,
    effects,
    drop,
    end,
    COPY,
  };
}

describe('a drop in the layers panel', () => {
  it('puts a layer above or under the row it lands on, as the panel shows them', () => {
    const { names, row, drop } = setup();
    expect(drop(row(0), row(2), false)?.label).toBe('layer.move');
    expect(names()).toEqual(['Layer 2', 'Layer 3', 'Layer 1']);
    drop(row(2), row(0), true);
    expect(names()).toEqual(['Layer 1', 'Layer 2', 'Layer 3']);
    drop(row(2), row(1), true);
    expect(names()).toEqual(['Layer 1', 'Layer 3', 'Layer 2']);
  });

  it('leaves a layer dropped on an effect or Add effect to the card around', () => {
    const { row, effect, end, drop } = setup();
    expect(drop(row(2), effect(1), true)).toBeUndefined();
    expect(drop(row(2), end(0), true)).toBeUndefined();
  });

  it('moves nothing where the layer already is, or onto itself', () => {
    const { row, drop } = setup();
    expect(drop(row(1), row(2), true)).toBeNull();
    expect(drop(row(1), row(0), false)).toBeNull();
    expect(drop(row(1), row(1), true)).toBeNull();
  });

  it('copies a layer with Ctrl held where it is dropped, even on its own place', () => {
    const { store, names, row, sceneNow, layers } = setup();
    const newId = sequentialIds(900);
    const copy = (dragged: DragRow, over: DropPlace, below: boolean) => {
      const landed = panelDrop(sceneNow(), dragged, over, below, true);
      const made = dropEdit(landed!, newId);
      store.commit(made.edit);
      return made;
    };
    const top = copy(row(0), row(2), false);
    expect(top.edit.label).toBe('layer.copy');
    expect(names()).toEqual(['Layer 1', 'Layer 2', 'Layer 3', 'Layer 1 copy']);
    expect(top.select).toEqual({ kind: 'layer', id: layers()[3]!.id });
    expect(layers()[3]!.effects).toHaveLength(3);
    copy(row(1), row(1), true);
    expect(names().slice(0, 3)).toEqual(['Layer 1', 'Layer 2 copy', 'Layer 2']);
    store.undo();
    expect(names()).toEqual(['Layer 1', 'Layer 2', 'Layer 3', 'Layer 1 copy']);
    copy(row(2), row(0), true);
    expect(names()[0]).toBe('Layer 3 copy');
    const gone: DragRow = { kind: 'layer', id: 'gone' as LayerId };
    expect(panelDrop(sceneNow(), row(0), gone, true, true)).toBeNull();
  });

  it('puts an effect before or after the effect it lands on', () => {
    const { chain, effect, effects, drop } = setup();
    const [e1, e2, e3] = effects;
    expect(drop(effect(0), effect(2), true)?.label).toBe('effect.move');
    expect(chain()).toEqual([e2, e3, e1]);
    drop(effect(0), effect(1), false);
    expect(chain()).toEqual([e1, e2, e3]);
    expect(drop(effect(0), effect(1), false)).toBeNull();
    expect(drop(effect(0), effect(0), true)).toBeNull();
  });

  it('moves an effect to another layer: on Add effect, beside an effect', () => {
    const { chainOf, effect, effects, drop, end, layers } = setup();
    const [e1, e2, e3] = effects;
    const other = layers()[1]!.id;
    expect(drop(effect(1), end(1), false)?.label).toBe('effect.move');
    expect(chainOf(1)).toEqual([e2]);
    drop(effect(2), effect(1, other), false);
    expect(chainOf(1)).toEqual([e3, e2]);
    drop(effect(0), effect(1, other), false);
    expect(chainOf(1)).toEqual([e3, e1, e2]);
    expect(chainOf(0)).toEqual([]);
    drop(effect(1, other), end(0), true);
    expect(chainOf(0)).toEqual([e2]);
  });

  it('moves an effect last inside its own layer by Add effect', () => {
    const { chain, effect, effects, drop, end } = setup();
    const [e1, e2, e3] = effects;
    drop(effect(0), end(0), false);
    expect(chain()).toEqual([e2, e3, e1]);
    expect(drop(effect(0), end(0), false)).toBeNull();
    expect(chain()).toEqual([e2, e3, e1]);
  });

  it('copies with Ctrl held: beside the effect itself, or into another layer', () => {
    const { chain, chainOf, effect, effects, drop, end, COPY } = setup();
    const [e1, e2, e3] = effects;
    expect(drop(effect(0), effect(0), true, true)?.label).toBe('effect.copy');
    expect(chain()).toEqual([e1, COPY, e2, e3]);
    const fresh = setup();
    fresh.drop(fresh.effect(2), fresh.end(1), false, true);
    expect(fresh.chainOf(1)).toEqual([fresh.COPY]);
    expect(fresh.chain()).toEqual(fresh.effects);
    expect(chainOf(1)).toEqual([]);
    expect(end(1).kind).toBe('end');
  });

  it('is no place for an effect: a layer’s card', () => {
    const { row, effect, drop } = setup();
    expect(drop(effect(0), row(1), true)).toBeUndefined();
  });

  it('names the row a drop leaves selected', () => {
    const { layers, sceneNow, effect, effects, end, row, COPY } = setup();
    const other = layers()[1]!.id;
    const moved = panelDrop(sceneNow(), effect(0), end(1), true, false);
    expect(dropEdit(moved!, () => COPY).select).toEqual({
      kind: 'effect',
      id: effects[0],
      layerId: other,
    });
    const copied = panelDrop(sceneNow(), effect(0), end(1), true, true);
    expect(dropEdit(copied!, () => COPY).select).toEqual({
      kind: 'effect',
      id: COPY,
      layerId: other,
    });
    const layer = panelDrop(sceneNow(), row(0), row(2), false, false);
    expect(dropEdit(layer!, () => COPY).select).toEqual(row(0));
  });
});

describe('a drag between the scene’s own effects and a layer', () => {
  it('moves a layer’s effect onto the scene’s Add effect, then copies it back with Ctrl', () => {
    const {
      store,
      sceneNow,
      effect,
      effects,
      end: endOf,
      chainOf,
      COPY,
    } = setup();
    const scene = sceneNow();
    const end: DropPlace = {
      kind: 'end',
      id: `end/${scene.id}`,
      holder: scene.id,
    };
    const moved = panelDrop(sceneNow(), effect(0), end, false, false);
    expect(moved).toMatchObject({ into: { id: scene.id } });
    const { edit, select } = dropEdit(moved!, () => COPY);
    store.commit(edit);
    expect(select).toEqual({
      kind: 'scene-effect',
      id: effects[0],
      sceneId: scene.id,
    });
    expect(sceneNow().effects.map((entry) => entry.id)).toEqual([effects[0]]);
    const back: DragRow = { kind: 'effect', id: effects[0]!, holder: scene.id };
    const copied = panelDrop(sceneNow(), back, endOf(1), false, true);
    store.commit(dropEdit(copied!, () => COPY).edit);
    expect(chainOf(1)).toEqual([COPY]);
    expect(sceneNow().effects.map((entry) => entry.id)).toEqual([effects[0]]);
  });
});

describe('Alt+Up and Alt+Down at the end of a layer’s effects', () => {
  it('take the effect last into the layer above, first into the one below', () => {
    const { layers } = setup();
    const [bottom, middle] = layers();
    const [first, , last] = bottom!.effects;
    expect(crossing(layers(), bottom!, first!, 'earlier')).toEqual({
      landing: { holder: middle!.id, to: 0 },
      into: middle,
    });
    expect(crossing(layers(), bottom!, last!, 'later')).toBeUndefined();
    const moved = { ...middle!, effects: [first!] };
    expect(crossing(layers(), moved, first!, 'later')).toEqual({
      landing: { holder: bottom!.id, to: 0 },
      into: bottom,
    });
  });

  it('leave any other move to the layer’s own chain', () => {
    const { layers } = setup();
    const [bottom] = layers();
    const [first, middle, last] = bottom!.effects;
    expect(crossing(layers(), bottom!, middle!, 'earlier')).toBeUndefined();
    expect(crossing(layers(), bottom!, last!, 'earlier')).toBeUndefined();
    expect(crossing(layers(), bottom!, first!, 'first')).toBeUndefined();
    expect(crossing(layers(), bottom!, last!, 'last')).toBeUndefined();
    const top = layers()[2]!;
    const alone = { ...top, effects: [first!] };
    expect(crossing(layers(), alone, first!, 'earlier')).toBeUndefined();
    const above = { ...layers()[1]!, effects: bottom!.effects };
    expect(crossing(layers(), above, last!, 'earlier')).toBeUndefined();
  });
});

describe('Alt+Up and Alt+Down between Scene effects and the top layer', () => {
  it('take the scene’s last effect first into the top layer', () => {
    const { layers, sceneNow } = setup();
    const [first, , last] = layers()[0]!.effects;
    const scene = { ...sceneNow(), effects: layers()[0]!.effects };
    const top = layers()[2]!;
    expect(sceneCrossing(scene, scene, last!, 'later')).toEqual({
      landing: { holder: top.id, to: 0 },
      select: { kind: 'effect', id: last!.id, layerId: top.id },
    });
    expect(sceneCrossing(scene, scene, last!, 'earlier')).toBeUndefined();
    expect(sceneCrossing(scene, scene, first!, 'later')).toBeUndefined();
  });

  it('take the top layer’s first effect last into Scene effects', () => {
    const { layers, sceneNow } = setup();
    const [first, last] = layers()[0]!.effects;
    const scene = { ...sceneNow(), effects: [last!] };
    const top = { ...layers()[2]!, effects: [first!, last!] };
    expect(sceneCrossing(scene, top, first!, 'earlier')).toEqual({
      landing: { holder: scene.id, to: 1 },
      select: { kind: 'scene-effect', id: first!.id, sceneId: scene.id },
    });
    expect(sceneCrossing(scene, top, last!, 'earlier')).toBeUndefined();
    expect(sceneCrossing(scene, top, first!, 'later')).toBeUndefined();
    const lower = { ...layers()[1]!, effects: [first!] };
    expect(sceneCrossing(scene, lower, first!, 'earlier')).toBeUndefined();
  });
});

describe('a move that can’t happen', () => {
  it('says the layer is already at the top or at the bottom', () => {
    const { layers } = setup();
    const [bottom, middle, top] = layers();
    expect(layerStop(layers(), top!, 'up')).toBe('Already at the top');
    expect(layerStop(layers(), top!, 'top')).toBe('Already at the top');
    expect(layerStop(layers(), top!, 'down')).toBeUndefined();
    expect(layerStop(layers(), bottom!, 'down')).toBe('Already at the bottom');
    expect(layerStop(layers(), bottom!, 'bottom')).toBe(
      'Already at the bottom',
    );
    expect(layerStop(layers(), bottom!, 'up')).toBeUndefined();
    expect(layerStop(layers(), middle!, 'top')).toBeUndefined();
    expect(layerStop(layers(), middle!, 'bottom')).toBeUndefined();
  });

  it('says the effect is already first or last', () => {
    const { layers } = setup();
    const chain = layers()[0]!.effects;
    const [first, middle, last] = chain;
    expect(effectStop(chain, first!, 'earlier')).toBe('Already first');
    expect(effectStop(chain, first!, 'first')).toBe('Already first');
    expect(effectStop(chain, first!, 'later')).toBeUndefined();
    expect(effectStop(chain, last!, 'later')).toBe('Already last');
    expect(effectStop(chain, last!, 'last')).toBe('Already last');
    expect(effectStop(chain, last!, 'first')).toBeUndefined();
    expect(effectStop(chain, middle!, 'first')).toBeUndefined();
    expect(effectStop(chain, middle!, 'last')).toBeUndefined();
  });
});
