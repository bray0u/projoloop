import { describe, expect, it } from 'vitest';
import { losses } from './delete-losses';
import { addLayer, deleteLayer } from './edits';
import {
  addEffect,
  copyEffectTo,
  placeEffect,
  setEffectBypassed,
  setEffectSecond,
} from './effect-edits';
import { createNewProject } from './new-project';
import {
  parseProject,
  type EffectId,
  type LayerId,
  type Source,
  type SourceId,
} from './project';
import { createProjectStore } from './project-store';
import { duplicateLayer, duplicateScene } from './scene-edits';
import { feedOrder, loopOf, shaderReads } from './second-pictures';
import { noChannels, SHADER_DEFINITION_ID } from './definitions/shader';
import { newGeneratedSource } from './sources';
import { sequentialIds, testId } from './test-ids';

const layerId = (n: number) => testId(100 + n) as LayerId;
const fx = (n: number) => testId(900 + n) as EffectId;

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
  const ids = [first.id, layerId(2), layerId(3)];
  ids.forEach((id, index) => {
    store.commit(addEffect(id, 'mix.crossfade', fx(index + 1)));
  });
  const reads = (n: number) =>
    store
      .getState()
      .project.scenes.flatMap((entry) => [...entry.layers, entry])
      .flatMap((holder) => holder.effects)
      .find((effect) => effect.id === fx(n))?.second;
  const read = (n: number, layer: LayerId | undefined) =>
    store.commit(setEffectSecond({ id: fx(n) }, layer)).ok;
  return { store, ids, scene, reads, read };
}

describe('a second picture', () => {
  it('is another layer of the scene, saved and opened with it', () => {
    const { store, ids, reads, read } = setUp();
    expect(read(1, ids[1])).toBe(true);
    const opened = parseProject(
      JSON.parse(JSON.stringify(store.getState().project)) as unknown,
    );
    expect(opened.ok).toBe(true);
    expect(reads(1)).toBe(ids[1]);
    expect(read(1, undefined)).toBe(true);
    expect(reads(1)).toBeUndefined();
  });

  it('is never its own layer, one the scene has not, nor a loop', () => {
    const { ids, read } = setUp();
    expect(read(1, ids[0])).toBe(false);
    expect(read(1, testId(199) as LayerId)).toBe(false);
    expect(read(1, ids[1])).toBe(true);
    expect(read(2, ids[2])).toBe(true);
    expect(read(3, ids[0])).toBe(false);
  });

  it('counts a bypassed effect for a loop: turning it on never makes one', () => {
    const { store, ids, read } = setUp();
    read(1, ids[1]);
    store.commit(setEffectBypassed(fx(1), true));
    expect(read(2, ids[0])).toBe(false);
  });

  it('becomes None when its layer is deleted, and Delete names it', () => {
    const { store, ids, reads, read } = setUp();
    read(1, ids[1]);
    read(3, ids[1]);
    expect(
      losses(store.getState().project, { kind: 'layer', id: ids[1] as never })
        .seconds,
    ).toBe(2);
    store.commit(deleteLayer(ids[1] as never));
    expect(reads(1)).toBeUndefined();
    expect(reads(3)).toBeUndefined();
  });

  it('follows the copied layers in a copied scene, and stays in a copied layer', () => {
    const { store, ids, scene, read } = setUp();
    read(1, ids[1]);
    store.commit(duplicateLayer(ids[0] as never, sequentialIds(700)));
    const copy = scene()?.layers[1];
    expect(copy?.effects[0]?.second).toBe(ids[1]);
    store.commit(duplicateScene(scene()?.id as never, sequentialIds(800)));
    const copied = store.getState().project.scenes[1];
    const reader = copied?.layers[0];
    expect(reader?.effects[0]?.second).toBe(copied?.layers[2]?.id);
    expect(copied?.layers[2]?.id).not.toBe(ids[1]);
  });

  it('becomes None when its effect lands on the layer it reads', () => {
    const { store, ids, read } = setUp();
    read(1, ids[1]);
    store.commit(placeEffect(fx(1), { holder: ids[1] as never, to: 0 }));
    const moved = store
      .getState()
      .project.scenes[0]?.layers[1]?.effects.find((e) => e.id === fx(1));
    expect(moved).toBeDefined();
    expect(moved?.second).toBeUndefined();
    store.commit(
      copyEffectTo(fx(2), fx(9), sequentialIds(600), {
        holder: ids[2] as never,
        to: 0,
      }),
    );
    expect(read(2, ids[2])).toBe(true);
  });

  it('becomes None when its move closes a loop through another layer; the move lands', () => {
    const { store, ids, reads, read } = setUp();
    read(1, ids[2]);
    read(3, ids[1]);
    expect(
      store.commit(placeEffect(fx(1), { holder: ids[1] as never, to: 0 })).ok,
    ).toBe(true);
    const moved = store
      .getState()
      .project.scenes[0]?.layers[1]?.effects.find((e) => e.id === fx(1));
    expect(moved).toBeDefined();
    expect(reads(1)).toBeUndefined();
    expect(reads(3)).toBe(ids[1]);
  });

  it('stays when another layer is deleted, or a move makes no loop', () => {
    const { store, ids, reads, read } = setUp();
    read(1, ids[1]);
    store.commit(deleteLayer(ids[2] as never));
    expect(reads(1)).toBe(ids[1]);
    store.commit(placeEffect(fx(2), { holder: ids[0] as never, to: 0 }));
    expect(reads(1)).toBe(ids[1]);
  });

  it('names a loop by the layers’ names when the project is checked', () => {
    const { store, ids } = setUp();
    const project = store.getState().project;
    const scene = project.scenes[0];
    if (!scene) throw new Error('No scene.');
    const looped = {
      ...scene,
      layers: scene.layers.map((layer, index) => ({
        ...layer,
        effects: layer.effects.map((effect) => ({
          ...effect,
          second: index === 0 ? ids[1] : ids[0],
        })),
      })),
    };
    const checked = parseProject(
      JSON.parse(JSON.stringify({ ...project, scenes: [looped] })) as unknown,
    );
    expect(checked.ok).toBe(false);
    expect(JSON.stringify(checked)).toContain(
      `${scene.name}: Layer 1 → Layer 2 → Layer 1 is a loop.`,
    );
  });

  it('lets a scene effect read any layer of its scene, None once it goes', () => {
    const { store, ids, scene, reads } = setUp();
    store.commit(addEffect(scene()?.id as never, 'mix.crossfade', fx(5)));
    expect(store.commit(setEffectSecond({ id: fx(5) }, ids[0])).ok).toBe(true);
    store.commit(deleteLayer(ids[0] as never));
    expect(reads(5)).toBeUndefined();
  });
});

describe('an emitter’s Layer shape', () => {
  it('reads a layer as a second picture: saved, refused in a loop, None once deleted', () => {
    const { store, ids, reads, read } = setUp();
    store.commit(addEffect(ids[2] as never, 'emit.particles', fx(6)));
    expect(read(6, ids[1])).toBe(true);
    expect(
      parseProject(
        JSON.parse(JSON.stringify(store.getState().project)) as unknown,
      ).ok,
    ).toBe(true);
    expect(read(2, ids[2])).toBe(false);
    store.commit(deleteLayer(ids[1] as never));
    expect(reads(6)).toBeUndefined();
  });

  it('is refused on an effect that reads no second picture', () => {
    const { store, ids, read } = setUp();
    store.commit(addEffect(ids[2] as never, 'color.invert', fx(7)));
    expect(read(7, ids[1])).toBe(false);
  });
});

describe('reading order', () => {
  const A = layerId(1);
  const B = layerId(2);
  const C = layerId(3);

  it('names the loop a choice would make, from the layer back to it', () => {
    const layers = [
      { id: A, effects: [{ second: B }] },
      { id: B, effects: [{ second: C }] },
      { id: C, effects: [] },
    ];
    expect(loopOf(layers, C, A)).toEqual([C, A, B, C]);
    expect(loopOf(layers, C, C)).toEqual([C, C]);
    expect(loopOf(layers, A, C)).toBeUndefined();
    expect(loopOf(layers, undefined, A)).toBeUndefined();
  });

  it('renders each fed layer after the ones it reads, and cuts a loop', () => {
    const reads = new Map<LayerId, LayerId[]>([
      [A, [B]],
      [B, [C]],
      [C, []],
    ]);
    expect(feedOrder(reads, [B, C])).toEqual({
      order: [C, B],
      cut: new Set(),
    });
    const loop = new Map<LayerId, LayerId[]>([
      [A, [B]],
      [B, [A]],
    ]);
    expect(feedOrder(loop, [A, B])).toEqual({
      order: [B, A],
      cut: new Set([`${B}>${A}`]),
    });
    const diamond = new Map<LayerId, LayerId[]>([
      [A, [B, C]],
      [B, [C]],
      [C, []],
    ]);
    expect(feedOrder(diamond, [A]).order).toEqual([C, B, A]);
  });
});

describe('the layers a Custom shader reads', () => {
  const STILL = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';
  const shaderReading = (id: number, from: LayerId): Source => {
    const source = newGeneratedSource(
      SHADER_DEFINITION_ID,
      testId(id) as SourceId,
    );
    if (source.definitionId !== SHADER_DEFINITION_ID) throw new Error('Kind.');
    const channels = noChannels();
    channels[1] = { from, filter: 'linear', wrap: 'clamp' };
    return {
      ...source,
      parameters: { ...source.parameters, code: STILL, channels },
    };
  };

  it('reads None where a saved shader names a layer the scene has not', () => {
    const { store, scene } = setUp();
    const made = store.commit(
      addLayer(scene()!.id, layerId(9), shaderReading(600, layerId(8))),
    );
    expect(made.ok).toBe(true);
    const added = scene()!.layers.at(-1)!.source;
    expect(shaderReads(added)).toEqual([]);
  });

  it('counts a picked layer the code never reads, for loops too', () => {
    const { store, ids, scene } = setUp();
    const reading = shaderReading(601, ids[1]!);
    expect(shaderReads(reading)).toEqual([ids[1]]);
    store.commit(addLayer(scene()!.id, layerId(9), reading));
    expect(shaderReads(scene()!.layers.at(-1)!.source)).toEqual([ids[1]]);
    expect(loopOf(scene()!.layers, ids[1], layerId(9))).toBeDefined();
  });
});
