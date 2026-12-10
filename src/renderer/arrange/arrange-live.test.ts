import { describe, expect, it } from 'vitest';
import {
  addArrangement,
  dropClips,
  setClipLength,
} from '../../domain/arrangement-edits';
import { createNewProject } from '../../domain/new-project';
import { onAirGuard } from '../../domain/on-air';
import { createProjectStore } from '../../domain/project-store';
import { addScene, deleteScene } from '../../domain/scene-edits';
import { placeSurfaces, resetPlaces } from '../../domain/stage-edits';
import { sequentialIds } from '../../domain/test-ids';
import { authorizedOn, createArrangeLive } from './arrange-live';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  store.commit(addArrangement(id(0xe1)));
  store.commit(addArrangement(id(0xe2)));
  const surface =
    store.getState().project.projectionArrangement.mappingSurfaces[0]!.id;
  let next = 0xf00;
  const drop = (scene: string, start: number) =>
    store.commit(
      dropClips(id(0xe1), { surfaces: [surface], scene, start }, () =>
        id((next += 1)),
      ),
    );
  return { store, drop, project: () => store.getState().project };
}

describe('live editing sessions on arrangements', () => {
  it('starts a session per authorization; another arrangement ends it', () => {
    const { project } = setup();
    const one = authorizedOn([], id(0xe1), project());
    expect(one).toMatchObject([
      { id: 1, arrangementId: id(0xe1), ended: false },
    ]);
    expect(authorizedOn(one, id(0xe1), project())).toEqual(one);
    const two = authorizedOn(one, id(0xe2), project());
    expect(two.map((session) => [session.id, session.ended])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(authorizedOn(two, undefined, project())).toMatchObject([
      { ended: true },
      { ended: true },
    ]);
    const back = authorizedOn(two, id(0xe1), project());
    expect(back.map((session) => [session.id, session.ended])).toEqual([
      [1, true],
      [2, true],
      [3, false],
    ]);
  });

  it('can undo its last change only while it is the last edit; Undo is not a change', () => {
    const { store, drop } = setup();
    const live = createArrangeLive(store);
    live.authorize(id(0xe1));
    const session = () => live.getState().sessions[0]!;
    expect(live.canUndo(session())).toBe(false);
    drop(id(0xa0), 0);
    drop(id(0xa0), 16);
    drop(id(0xa0), 32);
    expect(live.canUndo(session())).toBe(true);
    store.undo();
    expect(session().changes).toHaveLength(3);
    expect(live.canUndo(session())).toBe(false);
    const clip = store.getState().project.arrangements[0]!.clips[0]!.id;
    const gesture = {};
    for (const length of [2, 3]) {
      store.commit(setClipLength(id(0xe1), clip, length), gesture);
    }
    expect(session().changes).toHaveLength(4);
    live.dispose();
  });

  it('lists its changes, undoes the last, and reverts all; a deleted scene stays gone', () => {
    const { store, drop, project } = setup();
    drop(id(0xa0), 16);
    const live = createArrangeLive(store);
    live.authorize(id(0xe1));
    drop(project().scenes[0]!.id, 0);
    drop(id(0xa0), 40);
    const [session] = live.getState().sessions;
    expect(session?.changes.map((change) => change.label)).toEqual([
      'clip.add',
      'clip.add',
    ]);
    live.undoLast(session!);
    expect(project().arrangements[0]!.clips).toHaveLength(2);
    store.commit(live.revert(live.getState().sessions[0]!));
    expect(project().arrangements[0]!.clips.map((clip) => clip.start)).toEqual([
      16,
    ]);
    drop(project().scenes[0]!.id, 0);
    store.commit(deleteScene(id(0xa0)));
    store.commit(live.revert(live.getState().sessions[0]!));
    expect(project().arrangements[0]!.clips).toEqual([]);
    live.dispose();
  });

  it('logs surface places with the session and puts them back on Revert all', () => {
    const { store, project } = setup();
    const surface = project().projectionArrangement.mappingSurfaces[0]!.id;
    const place = { surface, x: 1, y: 0.5, size: 1, turn: 0 };
    store.commit(placeSurfaces([place]));
    const live = createArrangeLive(store);
    live.authorize(id(0xe1));
    store.commit(placeSurfaces([{ ...place, x: 2, turn: 30 }]));
    store.commit(resetPlaces([surface]));
    expect(live.getState().sessions[0]!.changes.map((c) => c.label)).toEqual([
      'stage.place',
      'stage.reset',
    ]);
    store.commit(live.revert(live.getState().sessions[0]!));
    expect(project().stagePlaces).toEqual([place]);
    live.dispose();
  });

  it('lets clip edits through On Air only with live editing on an arrangement', () => {
    const guard = (liveArrange?: string) =>
      onAirGuard({ editing: 'locked', liveEdit: [], liveArrange });
    expect(guard()('clip.add')).toBeDefined();
    expect(guard(id(0xe1))('clip.add')).toBeUndefined();
    expect(guard(id(0xe1))('arrangement.length')).toBeDefined();
    expect(guard()('arrangement.revert')).toBeUndefined();
  });
});
