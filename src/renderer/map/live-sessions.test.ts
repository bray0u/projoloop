import { describe, expect, it } from 'vitest';
import {
  addMask,
  addOutput,
  setBlendWidth,
  setCorners,
  setMaskFeather,
  setMaskInvert,
  setMaskPoints,
  setSurfaceOpacity,
  setSurfaceScene,
  setSurfaceShape,
} from '../../domain/map-edits';
import { addScene, deleteScene } from '../../domain/scene-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import type { Corners } from '../../domain/projection';
import { sequentialIds } from '../../domain/test-ids';
import { createLiveSessions, rejoined, touchedSurface } from './live-sessions';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const moved: Corners = [
  [0.1, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(addOutput(id(0x90), id(0x91)));
  const arrangement = () => store.getState().project.projectionArrangement;
  const first = arrangement().mappingSurfaces[0]!;
  const sessions = createLiveSessions({ store, now: () => 1000 });
  return {
    store,
    sessions,
    arrangement,
    output: arrangement().outputDestinations[0]!.id as string,
    surface: first.id,
    scene: first.scene,
    start: first.corners,
  };
}

describe('LIVE EDIT sessions', () => {
  it('lists the Map edits made on the authorized output', () => {
    const { store, sessions, output, surface } = setup();
    sessions.authorize([output]);
    store.commit(setCorners(surface, moved));
    store.commit(setCorners(id(0x91), moved));
    const [session] = sessions.getState().sessions;
    expect(session).toMatchObject({ destinationId: output, ended: undefined });
    expect(
      session!.changes.map((change) => [change.label, change.surface]),
    ).toEqual([['surface.corners', 'Surface 1']]);
  });

  it('ends a session when authorization ends, and starts a new one after', () => {
    const { sessions, output } = setup();
    sessions.authorize([output]);
    sessions.authorize([]);
    sessions.authorize([output]);
    expect(
      sessions
        .getState()
        .sessions.map((session) => [session.id, session.ended]),
    ).toEqual([
      [1, 1000],
      [2, undefined],
    ]);
  });

  it('undoes the newest change only while it is the next Undo', () => {
    const { store, sessions, output, surface, arrangement, start } = setup();
    sessions.authorize([output]);
    store.commit(setCorners(surface, moved));
    let [session] = sessions.getState().sessions;
    expect(sessions.canUndo(session!)).toBe(true);
    store.commit(setSurfaceOpacity(surface, 0.5));
    store.commit(setCorners(id(0x91), moved));
    [session] = sessions.getState().sessions;
    expect(sessions.canUndo(session!)).toBe(false);
    store.undo();
    sessions.undoLast(session!);
    expect(arrangement().mappingSurfaces[0]!.opacity).toBe(1);
    [session] = sessions.getState().sessions;
    sessions.undoLast(session!);
    expect(arrangement().mappingSurfaces[0]!.corners).toEqual(start);
  });

  it('keeps one change for a slider drag, which stays the next Undo', () => {
    const { store, sessions, output, surface, arrangement } = setup();
    sessions.authorize([output]);
    store.commit(setCorners(surface, moved));
    const drag = {};
    store.commit(setSurfaceOpacity(surface, 0.8), drag);
    store.commit(setSurfaceOpacity(surface, 0.6), drag);
    store.commit(setSurfaceOpacity(surface, 0.4), drag);
    expect(sessions.getState().sessions).toHaveLength(1);
    let [session] = sessions.getState().sessions;
    expect(session!.changes.map((change) => change.label)).toEqual([
      'surface.corners',
      'surface.opacity',
    ]);
    expect(session!.changes[1]!.entry).toBe(store.getState().undoStack.at(-1));
    expect(session!.changes[0]!.entry).toBe(store.getState().undoStack.at(-2));
    expect(sessions.canUndo(session!)).toBe(true);
    sessions.undoLast(session!);
    expect(arrangement().mappingSurfaces[0]!.opacity).toBe(1);
    [session] = sessions.getState().sessions;
    expect(session!.changes.map((change) => change.label)).toEqual([
      'surface.corners',
    ]);
  });

  it('leaves the sessions alone when a drag on another output joins its entry', () => {
    const { store, sessions, output, surface } = setup();
    sessions.authorize([output]);
    store.commit(setCorners(surface, moved));
    const before = sessions.getState().sessions;
    const drag = {};
    store.commit(setSurfaceOpacity(id(0x91), 0.8), drag);
    store.commit(setSurfaceOpacity(id(0x91), 0.6), drag);
    expect(sessions.getState().sessions).toBe(before);
    expect(rejoined(before, store.getState(), store.getState())).toBe(before);
  });

  it('reverts a whole session to its baseline as one new edit', () => {
    const { store, sessions, output, surface, scene, arrangement, start } =
      setup();
    sessions.authorize([output]);
    store.commit(setCorners(surface, moved));
    store.commit(setSurfaceScene(surface, null));
    store.commit(setSurfaceOpacity(surface, 0.5));
    const [session] = sessions.getState().sessions;
    store.commit(sessions.revert(session!));
    expect(arrangement().mappingSurfaces[0]).toMatchObject({
      corners: start,
      scene,
      opacity: 1,
    });
    expect(store.getState().undoStack.at(-1)?.label).toBe('live.revert');
    store.undo();
    expect(arrangement().mappingSurfaces[0]!.corners).toEqual(moved);
  });

  it('records mask and shape changes, and reverts them', () => {
    const { store, sessions, output, surface, arrangement } = setup();
    const window: [number, number][] = [
      [0.2, 0.2],
      [0.4, 0.2],
      [0.4, 0.6],
    ];
    store.commit(addMask(output as never, id(0xe1), window));
    sessions.authorize([output]);
    store.commit(setMaskPoints(id(0xe1), [...window, [0.2, 0.6]]));
    store.commit(setMaskFeather(id(0xe1), 30));
    store.commit(setMaskInvert(id(0xe1), true));
    store.commit(setSurfaceShape(surface, window));
    const [session] = sessions.getState().sessions;
    expect(
      session!.changes.map((change) => [change.label, change.surface]),
    ).toEqual([
      ['outputMask.points', 'Mask 1'],
      ['outputMask.feather', 'Mask 1'],
      ['outputMask.invert', 'Mask 1'],
      ['surface.shape', 'Surface 1'],
    ]);
    store.commit(sessions.revert(session!));
    expect(arrangement().outputMasks[0]).toMatchObject({
      points: window,
      featherPx: 0,
      invert: false,
    });
    expect(arrangement().mappingSurfaces[0]).not.toHaveProperty('shape');
  });

  it('records an edge blend change by its output and reverts it', () => {
    const { store, sessions, output, arrangement } = setup();
    store.commit(setBlendWidth(output as never, 'left', 100));
    sessions.authorize([output]);
    store.commit(setBlendWidth(output as never, 'left', 300));
    store.commit(setBlendWidth(output as never, 'right', 50));
    const [session] = sessions.getState().sessions;
    expect(
      session!.changes.map((change) => [change.label, change.surface]),
    ).toEqual([
      ['output.blend', 'Output 1'],
      ['output.blend', 'Output 1'],
    ]);
    store.commit(sessions.revert(session!));
    expect(arrangement().outputDestinations[0]!.blend).toMatchObject({
      left: { widthPx: 100 },
      right: { widthPx: 0 },
    });
  });

  it('starts a session on an output it does not know without a blend', () => {
    const { sessions } = setup();
    sessions.authorize(['no such output']);
    expect(sessions.getState().sessions[0]!.blend).toBeUndefined();
  });

  it('reverts to no blend when the output had none', () => {
    const { store, sessions, output, arrangement } = setup();
    sessions.authorize([output]);
    store.commit(setBlendWidth(output as never, 'top', 80));
    const [session] = sessions.getState().sessions;
    store.commit(sessions.revert(session!));
    expect(arrangement().outputDestinations[0]).not.toHaveProperty('blend');
  });

  it('reverts to no scene when the scene it started with was deleted', () => {
    const { store, sessions, output, surface, arrangement, start } = setup();
    store.commit(
      addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
    );
    store.commit(setSurfaceScene(surface, id(0xa0)));
    sessions.authorize([output]);
    store.commit(setCorners(surface, moved));
    store.commit(deleteScene(id(0xa0)));
    const [session] = sessions.getState().sessions;
    store.commit(sessions.revert(session!));
    expect(arrangement().mappingSurfaces[0]!.scene).toBeNull();
    expect(arrangement().mappingSurfaces[0]!.corners).toEqual(start);
  });

  it('finds the surface or the mask an edit touched, not an output', () => {
    const { store, output } = setup();
    store.commit(
      addMask(output as never, id(0xe1), [
        [0.2, 0.2],
        [0.4, 0.2],
        [0.4, 0.6],
      ]),
    );
    const { project } = store.getState();
    const entry = (list: string) =>
      ({
        forward: [
          {
            op: 'replace',
            path: ['projectionArrangement', list, 0, 'name'],
            value: 'Wall',
          },
        ],
      }) as never;
    expect(touchedSurface(project, entry('outputMasks'))).toEqual({
      destinationId: output,
      surface: 'Mask 1',
    });
    expect(
      touchedSurface(project, entry('outputDestinations')),
    ).toBeUndefined();
    expect(
      touchedSurface(project, {
        forward: [
          {
            op: 'replace',
            path: ['projectionArrangement', 'outputDestinations', 0, 'blend'],
            value: {},
          },
        ],
      } as never),
    ).toEqual({ destinationId: output, surface: 'Output 1' });
  });
});
