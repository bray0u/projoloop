import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { addScene } from '../../domain/scene-edits';
import { sequentialIds } from '../../domain/test-ids';
import { openedScene, shownScene } from './shown-scene';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function twoScenes() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  const { project } = store.getState();
  const [first, second] = project.scenes;
  return { project, first: first!, second: second! };
}

describe('the scene Prepare shows', () => {
  it('is the selection’s, else the chosen one, else the first', () => {
    const { project, first, second } = twoScenes();
    expect(shownScene(project, undefined, undefined)).toBe(first);
    expect(shownScene(project, undefined, second.id)).toBe(second);
    expect(
      shownScene(
        project,
        { kind: 'layer', id: first.layers[0]!.id },
        second.id,
      ),
    ).toBe(first);
    expect(shownScene(project, undefined, id(0xff))).toBe(first);
  });

  it('is the scene of a selected effect', () => {
    const { project, first, second } = twoScenes();
    const layer = second.layers[0]!;
    const withEffect = {
      ...project,
      scenes: [
        first,
        {
          ...second,
          layers: [{ ...layer, effects: [{ id: id(0xe1) }] as never }],
        },
      ],
    };
    expect(
      shownScene(
        withEffect,
        { kind: 'effect', id: id(0xe1) } as never,
        first.id,
      ),
    ).toBe(withEffect.scenes[1]);
    expect(
      shownScene(
        withEffect,
        { kind: 'effect', id: id(0xe2) } as never,
        first.id,
      ),
    ).toBe(first);
  });

  it('is open for a phone only while Prepare shows', () => {
    const { project, first, second } = twoScenes();
    const session = { selection: undefined, sceneId: second.id };
    expect(openedScene(project, session, 'prepare')).toBe(second.id);
    expect(openedScene(project, session, 'run')).toBeUndefined();
    expect(openedScene(project, session, 'map')).toBeUndefined();
    expect(
      openedScene(
        project,
        { selection: undefined, sceneId: undefined },
        'prepare',
      ),
    ).toBe(first.id);
    expect(
      openedScene({ ...project, scenes: [] }, session, 'prepare'),
    ).toBeUndefined();
  });
});
