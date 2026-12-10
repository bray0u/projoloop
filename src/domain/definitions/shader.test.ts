import { describe, expect, it } from 'vitest';
import { addLayer, deleteLayer, setShaderParameter } from '../edits';
import { showShaderDraft } from '../shader-edits';
import { addReaction, newReaction } from '../audio-edits';
import { createNewProject } from '../new-project';
import { addPoint } from '../timeline-edits';
import { trialProject } from '../trial';
import {
  isSource,
  parseProject,
  SHADER_LIMIT_REASON,
  shaderCount,
  type LayerId,
  type SourceId,
} from '../project';
import { createProjectStore } from '../project-store';
import { duplicateLayer, duplicateScene, renameScene } from '../scene-edits';
import { sequentialIds } from '../test-ids';
import { newGeneratedSource } from '../sources';
import {
  defaultShaderParameters,
  noChannels,
  SHADER_CODE_MAX,
  SHADER_DEFINITION_ID,
  SHADER_PREVIEW_SOURCE_ID,
  shaderParametersSchema,
  STARTER_SHADER,
} from './shader';

const id = '00000000-0000-4000-8000-000000000001' as SourceId;

const takes = (change: object) =>
  shaderParametersSchema.safeParse({ ...defaultShaderParameters(), ...change })
    .success;

describe('Custom shader source', () => {
  it('starts with the starter at full detail and real speed', () => {
    expect(defaultShaderParameters()).toEqual({
      code: STARTER_SHADER,
      common: '',
      buffers: [],
      channels: noChannels(),
      speed: 1,
      detail: 'full',
      restartWhenShown: false,
      variables: [],
      mouseX: 0,
      mouseY: 0,
      mouseDown: false,
    });
    expect(isSource(newGeneratedSource(SHADER_DEFINITION_ID, id))).toBe(true);
  });

  it('keeps Speed in 0 to 400 % and the code under its limit', () => {
    expect(takes({ speed: 0 })).toBe(true);
    expect(takes({ speed: 4 })).toBe(true);
    expect(takes({ speed: 4.01 })).toBe(false);
    expect(takes({ speed: -0.01 })).toBe(false);
    expect(takes({ code: 'x'.repeat(SHADER_CODE_MAX) })).toBe(true);
    expect(takes({ code: 'x'.repeat(SHADER_CODE_MAX + 1) })).toBe(false);
    expect(takes({ detail: 'quarter' })).toBe(false);
  });

  const shaderStore = (limit?: { count: number }) => {
    const ids = sequentialIds();
    const store = createProjectStore(
      createNewProject(ids),
      limit && { shadersPerScene: () => limit.count },
    );
    const scene = () => store.getState().project.scenes[0]!;
    const add = () =>
      store.commit(
        addLayer(
          scene().id,
          ids() as LayerId,
          newGeneratedSource(SHADER_DEFINITION_ID, ids() as SourceId),
        ),
      );
    return { ids, store, scene, add };
  };

  it('refuses a third one in a scene by default, by any edit, and counts each scene alone', () => {
    const { ids, store, scene, add } = shaderStore();
    expect(add().ok).toBe(true);
    expect(add().ok).toBe(true);
    expect(shaderCount(scene())).toBe(2);
    const third = add();
    expect(third).toMatchObject({
      ok: false,
      reasons: [`Scene 1 ${SHADER_LIMIT_REASON}`],
    });
    const top = scene().layers.at(-1)!;
    expect(store.commit(duplicateLayer(top.id, ids)).ok).toBe(false);
    expect(scene().layers).toHaveLength(3);
    expect(store.commit(duplicateScene(scene().id, ids)).ok).toBe(true);
    expect(store.getState().project.scenes.map(shaderCount)).toEqual([2, 2]);
  });

  it('follows the computer’s limit, read at each edit', () => {
    const limit = { count: 3 };
    const { add, scene } = shaderStore(limit);
    expect([add().ok, add().ok, add().ok, add().ok]).toEqual([
      true,
      true,
      true,
      false,
    ]);
    limit.count = 4;
    expect(add().ok).toBe(true);
    expect(shaderCount(scene())).toBe(4);
  });

  it('opens a project over the limit, edits it and refuses only a new shader', () => {
    const limit = { count: 3 };
    const { ids, store, scene, add } = shaderStore(limit);
    add();
    add();
    add();
    limit.count = 1;
    expect(parseProject(store.getState().project).ok).toBe(true);
    const top = scene().layers.at(-1)!;
    expect(store.commit(renameScene(scene().id, 'Kept')).ok).toBe(true);
    expect(add().ok).toBe(false);
    expect(store.commit(duplicateLayer(top.id, ids)).ok).toBe(false);
    expect(store.commit(duplicateScene(scene().id, ids)).ok).toBe(false);
    expect(store.commit(deleteLayer(top.id)).ok).toBe(true);
    expect(shaderCount(scene())).toBe(2);
    store.undo();
    expect(shaderCount(scene())).toBe(3);
  });

  it('shows a draft as a valid project while Speed has a reaction and a lane', () => {
    const ids = sequentialIds();
    const store = createProjectStore(createNewProject(ids));
    const scene = () => store.getState().project.scenes[0]!;
    const layerId = ids() as LayerId;
    const own = ids() as SourceId;
    store.commit(
      addLayer(
        scene().id,
        layerId,
        newGeneratedSource(SHADER_DEFINITION_ID, own),
      ),
    );
    const target = { owner: own, key: 'speed' };
    expect(
      store.commit(
        addReaction(layerId, newReaction(ids() as never, target, null)),
      ).ok,
    ).toBe(true);
    expect(
      store.commit(
        addPoint(scene().id, target, {
          id: ids() as never,
          beat: 0,
          value: 2,
        }),
      ).ok,
    ).toBe(true);
    const { project } = store.getState();
    const tried = trialProject(project, showShaderDraft(own, 'void main() {}'));
    expect(tried).not.toBe(project);
    const shown = tried.scenes[0]!;
    expect(shown.layers.at(-1)!.source.id).toBe(SHADER_PREVIEW_SOURCE_ID);
    expect(shown.layers.at(-1)!.reactions[0]!.target.owner).toBe(
      SHADER_PREVIEW_SOURCE_ID,
    );
    expect(shown.timeline.lanes[0]!.target.owner).toBe(
      SHADER_PREVIEW_SOURCE_ID,
    );
  });

  it('keeps the preview’s source ID out of a stored project', () => {
    const ids = sequentialIds();
    const store = createProjectStore(createNewProject(ids));
    const scene = store.getState().project.scenes[0]!;
    const added = store.commit(
      addLayer(
        scene.id,
        ids() as LayerId,
        newGeneratedSource(
          SHADER_DEFINITION_ID,
          SHADER_PREVIEW_SOURCE_ID as SourceId,
        ),
      ),
    );
    expect(added).toMatchObject({
      ok: false,
      reasons: ['Scene 1: Layer 2 uses a source ID kept for the preview.'],
    });
  });

  it('is set one parameter at a time, under its own Undo name', () => {
    const source = newGeneratedSource(SHADER_DEFINITION_ID, id);
    const project = { scenes: [{ layers: [{ source }] }] };
    const edit = setShaderParameter(id, 'detail', 'half');
    edit.change(project as never);
    expect(edit.label).toBe('shader.detail');
    expect(source.parameters).toEqual({
      ...defaultShaderParameters(),
      detail: 'half',
    });
  });

  it('shows a draft under the preview’s own source ID', () => {
    const source = newGeneratedSource(SHADER_DEFINITION_ID, id);
    const other = newGeneratedSource('generated.text', id);
    const scene = (shown: object) => ({
      layers: [{ source: shown, reactions: [] }],
      timeline: { lanes: [] },
    });
    const project = { scenes: [scene(source)] };
    showShaderDraft(id, 'void main() {}').change(project as never);
    expect(source.id).toBe(SHADER_PREVIEW_SOURCE_ID);
    expect(source.parameters).toMatchObject({ code: 'void main() {}' });
    showShaderDraft(id, 'x').change({ scenes: [scene(other)] } as never);
    expect(other.id).toBe(id);
  });
});
