import { describe, expect, it } from 'vitest';
import { defaultGradientParameters } from './definitions/gradient';
import { createNewProject } from './new-project';
import { parseProject } from './project';
import { sequentialIds } from './test-ids';

describe('createNewProject', () => {
  it('holds one scene with one visible layer showing the default Gradient', () => {
    const project = createNewProject(sequentialIds());

    expect(project.schemaVersion).toBe(1);
    expect(project.scenes).toHaveLength(1);
    const scene = project.scenes[0];
    expect(scene?.name).toBe('Scene 1');
    expect(scene?.layers).toHaveLength(1);
    const layer = scene?.layers[0];
    expect(layer).toMatchObject({ name: 'Layer 1', opacity: 1, visible: true });
    expect(layer?.source).toMatchObject({
      definitionId: 'generated.gradient',
      definitionVersion: 1,
      parameters: defaultGradientParameters(),
    });
  });

  it('loops its scene over 1 bar', () => {
    expect(createNewProject(sequentialIds()).scenes[0]!.timeline).toEqual({
      cycleBeats: 4,
      lanes: [],
    });
  });

  it('gives every item its own ID', () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0];
    const layer = scene?.layers[0];
    const ids = [project.projectId, scene?.id, layer?.id, layer?.source.id];
    expect(new Set(ids).size).toBe(4);
  });

  it('is a valid project', () => {
    const project = createNewProject(sequentialIds());
    expect(parseProject(project)).toEqual({ ok: true, project });
  });

  it('fails loudly when the ID generator is broken', () => {
    expect(() => createNewProject(() => 'same')).toThrow(
      /^Could not create a project: .*projectId/,
    );
  });
});
