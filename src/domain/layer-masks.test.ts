import { describe, expect, it } from 'vitest';
import { losses } from './delete-losses';
import { addLayer, deleteLayer } from './edits';
import { addEffect, setEffectSecond } from './effect-edits';
import { addMask, setMaskKind, setMaskSecond } from './mask-edits';
import { createNewProject } from './new-project';
import {
  parseProject,
  type EffectId,
  type LayerId,
  type MaskId,
  type Project,
  type SourceId,
} from './project';
import { createProjectStore } from './project-store';
import { duplicateLayer, duplicateScene } from './scene-edits';
import { newGeneratedSource } from './sources';
import { sequentialIds, testId } from './test-ids';

const layerId = (n: number) => testId(100 + n) as LayerId;
const fx = (n: number) => testId(900 + n) as EffectId;
const maskId = (n: number) => testId(950 + n) as MaskId;

function setUp() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const scene = () => store.getState().project.scenes[0];
  const first = scene()?.layers[0];
  if (!first) throw new Error('No layer.');
  for (const n of [2, 3]) {
    store.commit(
      addLayer(
        scene()?.id ?? ('' as never),
        layerId(n),
        newGeneratedSource(
          'generated.solid-color',
          testId(500 + n) as SourceId,
        ),
      ),
    );
  }
  const ids = [first.id, layerId(2), layerId(3)] as const;
  store.commit(addEffect(ids[0], 'color.invert', fx(1)));
  store.commit(addMask(fx(1), 'layer', maskId(1)));
  store.commit(addMask(ids[0], 'layer', maskId(2)));
  const masksOf = (project: Project) =>
    project.scenes
      .flatMap((entry) => entry.layers)
      .flatMap((layer) => [
        ...layer.masks,
        ...layer.effects.flatMap((effect) => effect.masks),
      ]);
  const reads = (n: number) =>
    masksOf(store.getState().project).find((mask) => mask.id === maskId(n))
      ?.second;
  const read = (n: number, layer: LayerId | undefined) =>
    store.commit(setMaskSecond(maskId(n), layer)).ok;
  return { store, ids, scene, reads, read, masksOf };
}

describe('a Layer mask', () => {
  it('reads another layer of the scene, saved and opened with it', () => {
    const { store, ids, reads, read } = setUp();
    expect(reads(1)).toBeUndefined();
    expect(read(1, ids[1])).toBe(true);
    expect(read(2, ids[2])).toBe(true);
    const opened = parseProject(
      JSON.parse(JSON.stringify(store.getState().project)) as unknown,
    );
    expect(opened.ok).toBe(true);
    expect(reads(1)).toBe(ids[1]);
    expect(reads(2)).toBe(ids[2]);
    expect(read(1, undefined)).toBe(true);
    expect(reads(1)).toBeUndefined();
  });

  it('never reads its own layer, one the scene has not, nor a loop', () => {
    const { store, ids, read } = setUp();
    expect(read(1, ids[0])).toBe(false);
    expect(read(2, ids[0])).toBe(false);
    expect(read(2, testId(199) as LayerId)).toBe(false);
    expect(read(2, ids[1])).toBe(true);
    store.commit(addEffect(ids[1], 'mix.crossfade', fx(2)));
    expect(store.commit(setEffectSecond({ id: fx(2) }, ids[0])).ok).toBe(false);
    expect(store.commit(setEffectSecond({ id: fx(2) }, ids[2])).ok).toBe(true);
  });

  it('is refused on a kind that reads no layer, and goes with a change of kind', () => {
    const { store, ids, reads, read } = setUp();
    store.commit(addMask(fx(1), 'brightness', maskId(3)));
    expect(read(3, ids[1])).toBe(false);
    read(1, ids[1]);
    store.commit(setMaskKind(maskId(1), 'brightness'));
    expect(reads(1)).toBeUndefined();
    store.commit(setMaskKind(maskId(1), 'layer'));
    expect(reads(1)).toBeUndefined();
  });

  it('reads None once its layer is deleted, and Delete counts it', () => {
    const { store, ids, reads, read } = setUp();
    read(1, ids[1]);
    read(2, ids[1]);
    expect(
      losses(store.getState().project, { kind: 'layer', id: ids[1] })
        .layerMasks,
    ).toBe(2);
    store.commit(deleteLayer(ids[1]));
    expect(reads(1)).toBeUndefined();
    expect(reads(2)).toBeUndefined();
  });

  it('keeps its layer in a copied layer, and follows the copies in a copied scene', () => {
    const { store, ids, scene, read } = setUp();
    read(1, ids[1]);
    read(2, ids[2]);
    store.commit(duplicateLayer(ids[0], sequentialIds(700)));
    const copy = scene()?.layers[1];
    expect(copy?.effects[0]?.masks[0]?.second).toBe(ids[1]);
    expect(copy?.masks[0]?.second).toBe(ids[2]);
    store.commit(duplicateScene(scene()?.id as never, sequentialIds(800)));
    const copied = store.getState().project.scenes[1];
    const reader = copied?.layers[0];
    expect(reader?.effects[0]?.masks[0]?.second).toBe(copied?.layers[2]?.id);
    expect(reader?.masks[0]?.second).toBe(copied?.layers[3]?.id);
    expect(copied?.layers[2]?.id).not.toBe(ids[1]);
  });

  it('on a scene effect, reads any layer of the scene', () => {
    const { store, ids, scene } = setUp();
    store.commit(addEffect(scene()?.id as never, 'color.invert', fx(5)));
    store.commit(addMask(fx(5), 'layer', maskId(5)));
    expect(store.commit(setMaskSecond(maskId(5), ids[0])).ok).toBe(true);
  });
});
