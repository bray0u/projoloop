import { describe, expect, it } from 'vitest';
import { addLayer, deleteLayer, setLayerSetting } from '../../domain/edits';
import { addEffect, setEffectSecond } from '../../domain/effect-edits';
import {
  LINKED_ORIGINAL,
  LINKED_SOURCE,
  linkedProject,
} from '../../domain/test-links';
import { createNewProject } from '../../domain/new-project';
import {
  isLink,
  type EffectId,
  type LayerId,
  type SceneId,
  type SourceId,
} from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { addScene } from '../../domain/scene-edits';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import type { Selection } from '../app/session-store';
import { copiedRow, pasteEdit } from './row-keys';

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const ids = sequentialIds(500);
  const scene = (n = 0) => store.getState().project.scenes[n]!;
  for (let n = 0; n < 2; n++) {
    store.commit(
      addLayer(
        scene().id,
        ids() as LayerId,
        newGeneratedSource('generated.solid-color', ids() as SourceId),
      ),
    );
  }
  const [bottom, middle, top] = scene().layers.map((layer) => layer.id);
  const fade = ids() as EffectId;
  const color = ids() as EffectId;
  store.commit(addEffect(bottom!, 'mix.crossfade', fade));
  store.commit(addEffect(bottom!, 'color.adjustment', color));
  store.commit(setEffectSecond({ id: fade }, middle));
  store.commit(
    addScene({
      scene: ids() as SceneId,
      layer: ids() as LayerId,
      source: ids() as SourceId,
    }),
  );
  const layer = (id: LayerId): Selection => ({ kind: 'layer', id });
  const effect = (id: EffectId, layerId = bottom!): Selection => ({
    kind: 'effect',
    id,
    layerId,
  });
  const newId = sequentialIds(900);
  const paste = (from: Selection, n: number, on?: Selection) => {
    const copy = copiedRow(scene(), from);
    const made = pasteEdit(scene(n), on, copy!, newId);
    expect(store.commit(made.edit)).toEqual({ ok: true });
    return made;
  };
  const names = (n = 0) => scene(n).layers.map((entry) => entry.name);
  const chain = (n: number) => scene().layers[n]!.effects.map(({ id }) => id);
  return {
    store,
    scene,
    bottom: bottom!,
    middle: middle!,
    top: top!,
    fade,
    color,
    layer,
    effect,
    paste,
    names,
    chain,
    newId,
  };
}

describe('a copied layer', () => {
  it('is pasted right above the selected layer, or the selected effect’s layer', () => {
    const { paste, layer, effect, bottom, middle, color, names, scene } =
      setup();
    const made = paste(layer(bottom), 0, layer(middle));
    expect(made.edit.label).toBe('layer.paste');
    expect(names()).toEqual(['Layer 1', 'Layer 2', 'Layer 1 copy', 'Layer 3']);
    expect(made.select).toEqual({ kind: 'layer', id: scene().layers[2]!.id });
    paste(layer(middle), 0, effect(color));
    expect(names().slice(0, 2)).toEqual(['Layer 1', 'Layer 2 copy']);
  });

  it('is pasted on top with nothing selected, or with a scene effect selected', () => {
    const { paste, layer, bottom, names, scene } = setup();
    paste(layer(bottom), 0);
    expect(names().at(-1)).toBe('Layer 1 copy');
    paste(layer(bottom), 0, {
      kind: 'scene-effect',
      id: 'none' as EffectId,
      sceneId: scene().id,
    });
    expect(names().at(-1)).toBe('Layer 1 copy 2');
  });

  it('gets new IDs everywhere: its source, its effects', () => {
    const { paste, layer, bottom, scene } = setup();
    paste(layer(bottom), 0);
    const [original] = scene().layers;
    const copy = scene().layers.at(-1)!;
    expect(copy.source.id).not.toBe(original!.source.id);
    expect(copy.effects.map(({ definitionId }) => definitionId)).toEqual(
      original!.effects.map(({ definitionId }) => definitionId),
    );
    const all = [...original!.effects, ...copy.effects].map(({ id }) => id);
    expect(new Set(all).size).toBe(4);
  });

  it('keeps its second picture in its scene; in another scene it reads None', () => {
    const { paste, layer, bottom, middle, scene } = setup();
    paste(layer(bottom), 0);
    expect(scene().layers.at(-1)!.effects[0]!.second).toBe(middle);
    paste(layer(bottom), 1);
    const pasted = scene(1).layers.at(-1)!;
    expect(pasted.effects).toHaveLength(2);
    expect(pasted.effects[0]!.second).toBeUndefined();
  });

  it('keeps its name where no layer has it, in another scene', () => {
    const { paste, layer, bottom, top, names } = setup();
    paste(layer(top), 1);
    paste(layer(bottom), 1);
    expect(names(1)).toEqual(['Layer 1', 'Layer 3', 'Layer 1 copy']);
  });

  it('is the layer as it was when copied', () => {
    const { store, scene, layer, top, newId, names } = setup();
    const copy = copiedRow(scene(), layer(top))!;
    store.commit(setLayerSetting(top, 'name', 'Renamed'));
    store.commit(pasteEdit(scene(1), undefined, copy, newId).edit);
    expect(names(1)).toEqual(['Layer 1', 'Layer 3']);
  });

  it('of a linked layer plays its original’s source as its own', () => {
    const store = createProjectStore(linkedProject());
    const scene = () => store.getState().project.scenes[0]!;
    const linked = scene().layers.find((entry) => isLink(entry.source))!;
    const copy = copiedRow(scene(), { kind: 'layer', id: linked.id })!;
    const made = pasteEdit(scene(), undefined, copy, sequentialIds(2000));
    expect(store.commit(made.edit)).toEqual({ ok: true });
    const pasted = scene().layers.at(-1)!;
    expect(pasted.id).toBe(made.select.id);
    expect(pasted.source.definitionId).toBe('media.video');
    expect(pasted.source.id).not.toBe(LINKED_SOURCE);
  });
});

describe('a cut media layer', () => {
  it('is pasted back with its file, after it and every layer linked to it left', () => {
    const store = createProjectStore(linkedProject());
    const scene = () => store.getState().project.scenes[0]!;
    const copy = copiedRow(scene(), { kind: 'layer', id: LINKED_ORIGINAL })!;
    const linked = scene().layers.find((entry) => isLink(entry.source))!;
    expect(store.commit(deleteLayer(linked.id))).toEqual({ ok: true });
    expect(store.commit(deleteLayer(LINKED_ORIGINAL))).toEqual({ ok: true });
    expect(scene().layers).toHaveLength(1);
    const made = pasteEdit(scene(), undefined, copy, sequentialIds(2000));
    expect(store.commit(made.edit)).toEqual({ ok: true });
    expect(scene().layers.at(-1)!.source.definitionId).toBe('media.video');
  });
});

describe('a copied effect', () => {
  it('is pasted right after the selected effect', () => {
    const { paste, effect, fade, color, chain } = setup();
    const made = paste(effect(color), 0, effect(fade));
    expect(made.edit.label).toBe('effect.paste');
    const [first, copy, last] = chain(0);
    expect([first, last]).toEqual([fade, color]);
    expect(made.select).toEqual({ ...effect(fade), id: copy });
    const end = paste(effect(fade), 0, effect(color));
    expect(chain(0).at(-1)).toBe(end.select.id);
  });

  it('is pasted last in the selected layer', () => {
    const { paste, effect, layer, color, top, chain } = setup();
    const made = paste(effect(color), 0, layer(top));
    expect(chain(2)).toHaveLength(1);
    expect(made.select).toEqual(effect(chain(2)[0]!, top));
  });

  it('is pasted last in a layer that has effects', () => {
    const { paste, effect, layer, color, bottom, chain } = setup();
    const third = paste(effect(color), 0, layer(bottom));
    expect(chain(0).at(-1)).toBe(third.select.id);
    const fourth = paste(effect(color), 0, layer(bottom));
    expect(chain(0)).toHaveLength(4);
    expect(chain(0).at(-1)).toBe(fourth.select.id);
  });

  it('is pasted last in Scene effects with nothing selected, or after the selected one', () => {
    const { paste, effect, color, fade, scene } = setup();
    const first = paste(effect(color), 0);
    const sceneId = scene().id;
    expect(first.select).toEqual({
      kind: 'scene-effect',
      id: scene().effects[0]!.id,
      sceneId,
    });
    paste(effect(color), 0);
    const second = paste(effect(fade), 0, first.select);
    expect(scene().effects.map(({ id }) => id)[1]).toBe(second.select.id);
    expect(scene().effects).toHaveLength(3);
  });

  it('reads None in another scene, and on the layer it read', () => {
    const { paste, effect, layer, fade, middle, scene, chain } = setup();
    paste(effect(fade), 1);
    expect(scene(1).effects[0]!.second).toBeUndefined();
    paste(effect(fade), 0, layer(middle));
    expect(chain(1)).toHaveLength(1);
    expect(scene().layers[1]!.effects[0]!.second).toBeUndefined();
  });
});

describe('what Ctrl+C copies', () => {
  it('is nothing with nothing selected, or a row that is gone', () => {
    const { scene, layer, effect } = setup();
    expect(copiedRow(scene(), undefined)).toBeUndefined();
    expect(copiedRow(scene(), layer('gone' as LayerId))).toBeUndefined();
    expect(copiedRow(scene(), effect('gone' as EffectId))).toBeUndefined();
  });

  it('is a scene effect too', () => {
    const { paste, effect, color, scene } = setup();
    const { select } = paste(effect(color), 0);
    expect(copiedRow(scene(), select)).toMatchObject({
      kind: 'effect',
      effect: { id: select.id, definitionId: 'color.adjustment' },
    });
  });
});
