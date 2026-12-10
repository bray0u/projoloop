import { describe, expect, it } from 'vitest';
import { newEffect } from './effects';
import { createNewProject } from './new-project';
import { createProjectStore } from './project-store';
import {
  addScene,
  deleteScene,
  duplicateLayer,
  duplicateScene,
  renameScene,
  setLaunchTiming,
  setTransition,
  setTransitionClock,
} from './scene-edits';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const arrangement = () => project().projectionArrangement;
  return {
    store,
    project,
    arrangement,
    first: project().scenes[0]!,
  };
}

const newIds = (start: number) => ({
  scene: id(start),
  layer: id(start + 1),
  source: id(start + 2),
});

describe('addScene', () => {
  it('adds Scene 2 with a Gradient layer, as one edit, changing no surface', () => {
    const { store, project, arrangement } = setup();
    const surfaces = arrangement().mappingSurfaces;
    expect(store.commit(addScene(newIds(0xa0)))).toEqual({ ok: true });
    const scene = project().scenes[1]!;
    expect(scene).toMatchObject({ id: id(0xa0), name: 'Scene 2' });
    expect(scene.layers.map((layer) => layer.source.definitionId)).toEqual([
      'generated.gradient',
    ]);
    expect(arrangement().mappingSurfaces).toEqual(surfaces);
    expect(scene.timeline).toEqual({ cycleBeats: 4, lanes: [] });
    store.undo();
    expect(project().scenes).toHaveLength(1);
  });

  it('suggests a name no scene uses', () => {
    const { store, project, first } = setup();
    store.commit(renameScene(first.id, 'Scene 2'));
    store.commit(addScene(newIds(0xa0)));
    expect(project().scenes[1]!.name).toBe('Scene 3');
  });
});

describe('renameScene', () => {
  it('renames a scene', () => {
    const { store, project, first } = setup();
    store.commit(renameScene(first.id, 'Intro'));
    expect(project().scenes[0]!.name).toBe('Intro');
  });

  it('refuses an empty name', () => {
    const { store, first } = setup();
    expect(store.commit(renameScene(first.id, '')).ok).toBe(false);
  });
});

describe('duplicateScene', () => {
  it('copies the scene right after it with new IDs everywhere and a name of its own', () => {
    const { store, project, first } = setup();
    let next = 0xb0;
    const newId = () => id(next++);
    expect(store.commit(duplicateScene(first.id, newId))).toEqual({
      ok: true,
    });
    const [original, copy] = project().scenes;
    expect(copy!.name).toBe('Scene 1 copy');
    expect(copy!.id).not.toBe(original!.id);
    expect(copy!.layers[0]!.id).not.toBe(original!.layers[0]!.id);
    expect(copy!.layers[0]!.source.id).not.toBe(original!.layers[0]!.source.id);
    expect(copy!.layers[0]!.source.parameters).toEqual(
      original!.layers[0]!.source.parameters,
    );
  });

  it('copies the scene’s own effects under new IDs', () => {
    const made = createNewProject(sequentialIds());
    const [scene] = made.scenes;
    const glow = { ...newEffect('color.adjustment', id(0x90)), bypassed: true };
    const store = createProjectStore({
      ...made,
      scenes: [{ ...scene!, effects: [glow] }],
    });
    let next = 0xb0;
    expect(store.commit(duplicateScene(scene!.id, () => id(next++)))).toEqual({
      ok: true,
    });
    const [, copy] = store.getState().project.scenes;
    expect(copy!.effects).toHaveLength(1);
    expect(copy!.effects[0]!.id).not.toBe(glow.id);
    expect(copy!.effects[0]).toMatchObject({
      definitionId: glow.definitionId,
      bypassed: true,
      parameters: glow.parameters,
    });
  });
});

describe('deleteScene', () => {
  it('deletes a scene; the surfaces starting with it start with nothing', () => {
    const { store, project, arrangement, first } = setup();
    store.commit(addScene(newIds(0xa0)));
    store.commit(deleteScene(first.id));
    expect(project().scenes.map((scene) => scene.id)).toEqual([id(0xa0)]);
    expect(arrangement().mappingSurfaces[0]!.scene).toBeNull();
  });

  it('never deletes the last scene', () => {
    const { store, project, first } = setup();
    store.commit(deleteScene(first.id));
    expect(project().scenes).toHaveLength(1);
    expect(store.getState().undoStack).toHaveLength(0);
  });
});

describe('launch timing', () => {
  it('sets the project launch timing', () => {
    const { store, project } = setup();
    store.commit(setLaunchTiming('beat'));
    expect(project().launchTiming).toBe('beat');
  });
});

describe('the show’s transitions', () => {
  it('start as Cut on both sides, then each side takes a kind and a length', () => {
    const { store, project } = setup();
    const cut = { kind: 'cut', beats: 1, seconds: 1 };
    expect(project().transitions).toEqual({ start: cut, end: cut });
    store.commit(setTransition('start', { kind: 'crossfade' }));
    store.commit(setTransition('start', { beats: 2.5 }));
    store.commit(setTransition('end', { kind: 'fade', beats: 4 }));
    expect(project().transitions).toEqual({
      start: { kind: 'crossfade', beats: 2.5, seconds: 1 },
      end: { kind: 'fade', beats: 4, seconds: 1 },
    });
  });

  it('each side keeps a length in seconds beside its beats', () => {
    const { store, project } = setup();
    store.commit(setTransition('end', { kind: 'fade', seconds: 12.5 }));
    expect(project().transitions.end).toEqual({
      kind: 'fade',
      beats: 1,
      seconds: 12.5,
    });
    expect(store.commit(setTransition('end', { seconds: 31 })).ok).toBe(false);
    expect(store.commit(setTransition('end', { seconds: 0.05 })).ok).toBe(
      false,
    );
    expect(project().transitions.end.seconds).toBe(12.5);
  });

  it('count their lengths in beats, until the show is set to seconds; Undo goes back', () => {
    const { store, project } = setup();
    expect(project().transitionClock).toBe('beats');
    expect(store.commit(setTransitionClock('seconds'))).toEqual({ ok: true });
    expect(project().transitionClock).toBe('seconds');
    expect(project().transitions).toEqual({
      start: { kind: 'cut', beats: 1, seconds: 1 },
      end: { kind: 'cut', beats: 1, seconds: 1 },
    });
    store.undo();
    expect(project().transitionClock).toBe('beats');
  });
});

describe('a copy in the middle', () => {
  it('goes right after its scene, keeping the scene after it', () => {
    const { store, project, first } = setup();
    store.commit(addScene(newIds(0xa0)));
    let next = 0xc0;
    store.commit(duplicateScene(first.id, () => id(next++)));
    expect(project().scenes.map((scene) => scene.name)).toEqual([
      'Scene 1',
      'Scene 1 copy',
      'Scene 2',
    ]);
  });

  it('goes right after its layer, keeping the layer after it', () => {
    const { store, project, first } = setup();
    let next = 0xd0;
    const newId = () => id(next++);
    const layer = first.layers[0]!.id;
    store.commit(duplicateLayer(layer, newId));
    store.commit(duplicateLayer(layer, newId));
    expect(project().scenes[0]!.layers).toHaveLength(3);
  });
});
