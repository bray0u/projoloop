import { describe, expect, it } from 'vitest';
import type { Media, MediaId } from '../../domain/definitions/media';
import { defaultShaderParameters } from '../../domain/definitions/shader';
import { createNewProject } from '../../domain/new-project';
import { addLayer } from '../../domain/edits';
import type { LayerId, SourceId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { newGeneratedSource } from '../../domain/sources';
import { shaderPresetBody } from '../../domain/shader-presets';
import { sequentialIds } from '../../domain/test-ids';
import { addLayerEdit, changeSourceEdit } from './add-layer';
import type { SourceChoice } from './inspector/SourcePicker';

const image: Media = {
  id: '00000000-0000-4000-8000-000000000901' as MediaId,
  name: 'a.png',
  kind: 'image',
  byteSize: 1,
  location: { type: 'linked', relativePath: 'a.png' },
};

function added(choice: SourceChoice) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const scene = store.getState().project.scenes[0]!;
  const ids = sequentialIds(500);
  const edit = addLayerEdit(choice, scene.id, ids);
  if (edit) store.commit(edit);
  const { project } = store.getState();
  return {
    project,
    top: project.scenes[0]!.layers.at(-1),
    count: project.scenes[0]!.layers.length,
    before: scene.layers.length,
  };
}

describe('adding a layer from the picker', () => {
  it('adds a generated, camera, or media layer on top', () => {
    expect(
      added({ kind: 'generated', definitionId: 'generated.solid-color' }).top
        ?.source.definitionId,
    ).toBe('generated.solid-color');
    expect(added({ kind: 'camera' }).top?.source.definitionId).toBe(
      'capture.camera',
    );
    expect(added({ kind: 'screen' }).top?.source.definitionId).toBe(
      'capture.screen',
    );
    const media = added({ kind: 'media', family: 'image', media: [image] });
    expect(media.top?.source.definitionId).toBe('media.image');
    expect(media.project.media).toEqual([image]);
    expect(media.count).toBe(media.before + 1);
  });

  it('adds nothing when the media do not make a source', () => {
    const none = added({ kind: 'media', family: 'files', media: [] });
    expect(none.count).toBe(none.before);
  });
});

describe('changing a source from the picker', () => {
  function changed(choice: SourceChoice) {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    const change = changeSourceEdit(choice, layer, sequentialIds(500));
    if (change) store.commit(change.edit);
    const { project } = store.getState();
    return { project, layer: project.scenes[0]!.layers[0]!, before: layer };
  }

  it('gives the layer the chosen kind, with its files', () => {
    const { project, layer, before } = changed({
      kind: 'media',
      family: 'image',
      media: [image],
    });
    expect(layer.source.definitionId).toBe('media.image');
    expect(layer.source.id).toBe(before.source.id);
    expect(project.media).toEqual([image]);
    expect(changed({ kind: 'camera' }).layer.source.definitionId).toBe(
      'capture.camera',
    );
    expect(changed({ kind: 'screen' }).layer.source.definitionId).toBe(
      'capture.screen',
    );
  });

  it('changes nothing when the files do not make a source', () => {
    const { layer, before } = changed({
      kind: 'media',
      family: 'files',
      media: [],
    });
    expect(layer).toEqual(before);
  });
});

describe('a saved shader from the picker', () => {
  it('adds a Custom shader layer with the preset’s fields, the mouse at rest', () => {
    const shader = {
      ...shaderPresetBody(defaultShaderParameters()),
      code: 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }',
      speed: 2,
    };
    const { top, count, before } = added({ kind: 'shader-preset', shader });
    expect(count).toBe(before + 1);
    expect(top?.source).toMatchObject({
      definitionId: 'generated.shader',
      parameters: { ...shader, mouseX: 0, mouseY: 0, mouseDown: false },
    });
  });
});

describe('a saved shader through Change source', () => {
  const shader = {
    ...shaderPresetBody(defaultShaderParameters()),
    code: 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }',
    speed: 3,
  };

  it('gives a Custom shader layer the preset’s fields, as the Preset row’s Apply does', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!;
    const sourceId = '00000000-0000-4000-8000-000000000700' as SourceId;
    store.commit(
      addLayer(
        scene.id,
        '00000000-0000-4000-8000-000000000800' as LayerId,
        newGeneratedSource('generated.shader', sourceId),
      ),
    );
    const layer = store.getState().project.scenes[0]!.layers.at(-1)!;
    const change = changeSourceEdit(
      { kind: 'shader-preset', shader },
      layer,
      sequentialIds(500),
    );
    expect(change?.doomed).toEqual({
      kind: 'variables',
      source: sourceId,
      names: [],
      mouse: false,
    });
    if (change) store.commit(change.edit);
    const source = store.getState().project.scenes[0]!.layers.at(-1)!.source;
    expect(source.id).toBe(sourceId);
    expect(source.parameters).toMatchObject({ code: shader.code, speed: 3 });
  });

  it('makes another layer a Custom shader with them', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    const change = changeSourceEdit(
      { kind: 'shader-preset', shader },
      layer,
      sequentialIds(500),
    );
    if (change) store.commit(change.edit);
    expect(store.getState().project.scenes[0]!.layers[0]!.source).toMatchObject(
      {
        definitionId: 'generated.shader',
        parameters: { code: shader.code, speed: 3 },
      },
    );
  });
});
