import { describe, expect, it } from 'vitest';
import {
  channelFor,
  NO_CHANNEL,
  type ChannelFrom,
  type ShaderBoxes,
} from './definitions/shader';
import { losses } from './delete-losses';
import { addLayer, deleteLayer } from './edits';
import { addEffect, setEffectSecond } from './effect-edits';
import { createNewProject } from './new-project';
import {
  parseProject,
  type EffectId,
  type LayerId,
  type Project,
  type Source,
  type SourceId,
} from './project';
import { createProjectStore } from './project-store';
import { duplicateLayer, duplicateScene, pasteLayer } from './scene-edits';
import { loopOf } from './second-pictures';
import { applyShaderCode } from './shader-edits';
import { applyShaderPreset, shaderPresetBody } from './shader-presets';
import { newGeneratedSource } from './sources';
import { changeSource } from './source-edits';
import { sequentialIds, testId } from './test-ids';

const layerId = (n: number) => testId(100 + n) as LayerId;
const shaderSource = testId(501) as SourceId;
const reading = (channel: number) =>
  `void mainImage(out vec4 c, in vec2 p) { c = texture(iChannel${String(channel)}, p); }`;

function boxes(image: ChannelFrom, buffer?: ChannelFrom): ShaderBoxes {
  return {
    code: reading(0),
    common: '',
    buffers:
      buffer === undefined
        ? []
        : [
            {
              code: reading(2),
              channels: [
                NO_CHANNEL,
                NO_CHANNEL,
                channelFor(buffer),
                NO_CHANNEL,
              ],
            },
          ],
    channels: [channelFor(image), NO_CHANNEL, NO_CHANNEL, NO_CHANNEL],
  };
}

function setUp() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const scene = () => store.getState().project.scenes[0];
  const sceneId = scene()?.id ?? ('' as never);
  store.commit(
    addLayer(
      sceneId,
      layerId(1),
      newGeneratedSource('generated.shader', shaderSource),
    ),
  );
  for (const n of [2, 3]) {
    store.commit(
      addLayer(
        sceneId,
        layerId(n),
        newGeneratedSource(
          'generated.solid-color',
          testId(500 + n) as SourceId,
        ),
      ),
    );
    store.commit(
      addEffect(layerId(n), 'mix.crossfade', testId(900 + n) as EffectId),
    );
  }
  const pick = (code: ShaderBoxes) =>
    store.commit(applyShaderCode(shaderSource, code)).ok;
  const shaderOf = (project: Project, at: LayerId = layerId(1)) => {
    const source = project.scenes
      .flatMap((entry) => entry.layers)
      .find((layer) => layer.id === at)?.source;
    if (source?.definitionId !== 'generated.shader')
      throw new Error('No shader.');
    return source.parameters;
  };
  const picks = () => {
    const { channels, buffers } = shaderOf(store.getState().project);
    return [channels[0].from, buffers[0]?.channels[2].from];
  };
  return { store, scene, pick, picks, shaderOf };
}

describe('a Custom shader’s channel that reads a layer (228)', () => {
  it('reads another layer of its scene, in Image and in a buffer, saved and opened', () => {
    const { store, pick, picks } = setUp();
    expect(pick(boxes(layerId(2), layerId(3)))).toBe(true);
    expect(picks()).toEqual([layerId(2), layerId(3)]);
    const opened = parseProject(
      JSON.parse(JSON.stringify(store.getState().project)) as unknown,
    );
    expect(opened.ok).toBe(true);
  });

  it('is never its own layer, one the scene has not, nor a loop', () => {
    const { store, pick } = setUp();
    expect(pick(boxes(layerId(1)))).toBe(false);
    expect(pick(boxes(testId(199) as LayerId))).toBe(false);
    store.commit(setEffectSecond({ id: testId(902) as EffectId }, layerId(1)));
    expect(pick(boxes(layerId(2)))).toBe(false);
    expect(pick(boxes(layerId(3)))).toBe(true);
  });

  it('makes a loop a second picture may not close', () => {
    const { store, scene, pick } = setUp();
    pick(boxes(layerId(2)));
    const layers = scene()?.layers ?? [];
    expect(loopOf(layers, layerId(2), layerId(1))).toEqual([
      layerId(2),
      layerId(1),
      layerId(2),
    ]);
    expect(
      store.commit(setEffectSecond({ id: testId(902) as EffectId }, layerId(1)))
        .ok,
    ).toBe(false);
  });

  it('becomes None when its layer is deleted, and Delete names the shader', () => {
    const { store, pick, picks } = setUp();
    pick(boxes(layerId(2), layerId(2)));
    const lost = losses(store.getState().project, {
      kind: 'layer',
      id: layerId(2),
    });
    const name = store
      .getState()
      .project.scenes[0]?.layers.find((layer) => layer.id === layerId(1))?.name;
    expect(lost.shaders).toEqual([name]);
    store.commit(deleteLayer(layerId(2)));
    expect(picks()).toEqual(['none', 'none']);
  });

  it('follows the copied layers in a copied scene, and stays in a copied layer', () => {
    const { store, scene, pick, shaderOf } = setUp();
    pick(boxes(layerId(2), layerId(3)));
    store.commit(duplicateLayer(layerId(1), sequentialIds(700)));
    const copy = scene()?.layers.find(
      (layer) =>
        layer.id !== layerId(1) &&
        layer.source.definitionId === 'generated.shader',
    );
    if (!copy) throw new Error('No copy.');
    expect(shaderOf(store.getState().project, copy.id).channels[0].from).toBe(
      layerId(2),
    );
    store.commit(duplicateScene(scene()?.id as never, sequentialIds(800)));
    const copied = store.getState().project.scenes[1];
    const names = (id: ChannelFrom) =>
      copied?.layers.find((layer) => layer.id === id)?.name;
    const reader = copied?.layers.find(
      (layer) => layer.source.definitionId === 'generated.shader',
    );
    if (reader?.source.definitionId !== 'generated.shader') {
      throw new Error('No copied shader.');
    }
    const { channels, buffers } = reader.source.parameters;
    expect(channels[0].from).not.toBe(layerId(2));
    expect(names(channels[0].from)).toBe(
      scene()?.layers.find((layer) => layer.id === layerId(2))?.name,
    );
    expect(names(buffers[0]?.channels[2].from ?? 'none')).toBe(
      scene()?.layers.find((layer) => layer.id === layerId(3))?.name,
    );
  });

  it('keeps a preset’s layer read in its scene, and reads None where the layer is not', () => {
    const { store, pick, picks, shaderOf } = setUp();
    pick(boxes(layerId(2), layerId(3)));
    const body = shaderPresetBody(shaderOf(store.getState().project));
    pick(boxes('noise-2d', 'noise-2d'));
    expect(store.commit(applyShaderPreset(shaderSource, body)).ok).toBe(true);
    expect(picks()).toEqual([layerId(2), layerId(3)]);
    store.commit(deleteLayer(layerId(3)));
    expect(store.commit(applyShaderPreset(shaderSource, body)).ok).toBe(true);
    expect(picks()).toEqual([layerId(2), 'none']);
  });

  it('reads None as a saved shader added as a layer, or given to a layer, where its layer is not (228)', () => {
    const { store, pick, shaderOf } = setUp();
    pick(boxes(layerId(2)));
    const body = shaderPresetBody(shaderOf(store.getState().project));
    const project = store.getState().project;
    store.commit(
      duplicateScene(project.scenes[0]?.id as never, sequentialIds(800)),
    );
    const other = store.getState().project.scenes[1];
    if (!other) throw new Error('No second scene.');
    const saved = (n: number): Source => {
      const source = newGeneratedSource(
        'generated.shader',
        testId(600 + n) as SourceId,
      );
      if (source.definitionId === 'generated.shader') {
        Object.assign(source.parameters, body);
      }
      return source;
    };
    expect(
      store.commit(addLayer(other.id, testId(160) as LayerId, saved(1))).ok,
    ).toBe(true);
    expect(
      shaderOf(store.getState().project, testId(160) as LayerId).channels[0]
        .from,
    ).toBe('none');
    const given = other.layers.find(
      (layer) => layer.source.definitionId === 'generated.solid-color',
    );
    if (!given) throw new Error('No layer to give the shader to.');
    store.commit(deleteLayer(testId(160) as LayerId));
    expect(store.commit(changeSource(given.id, saved(2), [])).ok).toBe(true);
    expect(shaderOf(store.getState().project, given.id).channels[0].from).toBe(
      'none',
    );
  });

  it('reads None once pasted in a scene without its layer', () => {
    const { store, pick, shaderOf } = setUp();
    pick(boxes(layerId(2)));
    const project = store.getState().project;
    const layer = project.scenes[0]?.layers.find((l) => l.id === layerId(1));
    if (!layer) throw new Error('No layer.');
    store.commit(
      duplicateScene(project.scenes[0]?.id as never, sequentialIds(800)),
    );
    const other = store.getState().project.scenes[1];
    if (!other) throw new Error('No second scene.');
    const before = new Set(other.layers.map((l) => l.id));
    expect(
      store.commit(pasteLayer(other.id, layer, 0, sequentialIds(600))).ok,
    ).toBe(true);
    const pasted = store
      .getState()
      .project.scenes[1]?.layers.find((l) => !before.has(l.id));
    if (!pasted) throw new Error('Nothing pasted.');
    expect(shaderOf(store.getState().project, pasted.id).channels[0].from).toBe(
      'none',
    );
  });
});
