import { describe, expect, it } from 'vitest';
import {
  addMask,
  addOutput,
  addSurface,
  deleteMask,
  deleteOutput,
  deleteSurface,
  duplicateOutput,
  duplicateSurface,
  renameMask,
  renameOutput,
  renameSurface,
  resetSurface,
  setCorners,
  setBlendGamma,
  setBlendPower,
  setBlendWidth,
  setKeepShape,
  setMaskFeather,
  setMaskInvert,
  setMaskPoints,
  setRenderSize,
  setSurfaceOpacity,
  setSurfaceScene,
  setSurfaceShape,
} from './map-edits';
import { createNewProject } from './new-project';
import { createProjectStore } from './project-store';
import { fullFrame, type Corners } from './projection';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const arrangement = () => store.getState().project.projectionArrangement;
  const first = arrangement();
  return {
    store,
    arrangement,
    sceneId: store.getState().project.scenes[0]!.id,
    output: first.outputDestinations[0]!.id,
    surface: first.mappingSurfaces[0]!.id,
  };
}

const moved: Corners = [
  [0.1, 0.1],
  [0.9, 0],
  [1, 1],
  [0, 0.8],
];

describe('outputs', () => {
  it('adds Output 2 with its own full-frame Surface 2', () => {
    const { store, arrangement } = setup();
    expect(store.commit(addOutput(id(0xa1), id(0xa2)))).toEqual({ ok: true });
    expect(arrangement().outputDestinations.at(-1)).toEqual({
      id: id(0xa1),
      name: 'Output 2',
      keepShape: true,
    });
    expect(arrangement().mappingSurfaces.at(-1)).toMatchObject({
      id: id(0xa2),
      name: 'Surface 2',
      outputDestinationId: id(0xa1),
      scene: null,
      opacity: 1,
    });
  });

  it('renames an output', () => {
    const { store, arrangement, output } = setup();
    store.commit(renameOutput(output, 'Left wall'));
    expect(arrangement().outputDestinations[0]?.name).toBe('Left wall');
  });

  it('deletes an output with its surfaces', () => {
    const { store, arrangement, output } = setup();
    store.commit(deleteOutput(output));
    expect(arrangement()).toEqual({
      outputDestinations: [],
      mappingSurfaces: [],
      outputMasks: [],
    });
    store.undo();
    expect(arrangement().mappingSurfaces).toHaveLength(1);
  });
});

describe('mapping surfaces', () => {
  it('adds a full-frame surface to an output', () => {
    const { store, arrangement, output } = setup();
    store.commit(addSurface(output, id(0xb1)));
    expect(arrangement().mappingSurfaces.at(-1)).toEqual({
      id: id(0xb1),
      name: 'Surface 2',
      outputDestinationId: output,
      corners: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      scene: null,
      opacity: 1,
    });
  });

  it('adds nothing to an output that is gone', () => {
    const { store, arrangement } = setup();
    store.commit(addSurface(id(0xff), id(0xb1)));
    expect(arrangement().mappingSurfaces).toHaveLength(1);
  });

  it('renames, moves corners, and resets to full frame, each as one Undo step', () => {
    const { store, arrangement, surface } = setup();
    store.commit(renameSurface(surface, 'Screen'));
    store.commit(setCorners(surface, moved));
    expect(arrangement().mappingSurfaces[0]).toMatchObject({
      name: 'Screen',
      corners: moved,
    });
    store.commit(resetSurface(surface));
    expect(arrangement().mappingSurfaces[0]?.corners[0]).toEqual([0, 0]);
    store.undo();
    expect(arrangement().mappingSurfaces[0]?.corners).toEqual(moved);
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'surface.name',
      'surface.corners',
    ]);
  });

  it('deletes a surface', () => {
    const { store, arrangement, surface } = setup();
    store.commit(deleteSurface(surface));
    expect(arrangement().mappingSurfaces).toEqual([]);
  });
});

describe('a surface’s Starting scene and opacity', () => {
  it('starts with the first scene in a new project', () => {
    const { arrangement, sceneId } = setup();
    expect(arrangement().mappingSurfaces[0]).toMatchObject({
      scene: sceneId,
      opacity: 1,
    });
  });

  it('sets the Starting scene, or none, and the opacity, each as one Undo step', () => {
    const { store, arrangement, surface } = setup();
    store.commit(setSurfaceScene(surface, null));
    store.commit(setSurfaceOpacity(surface, 0.25));
    expect(arrangement().mappingSurfaces[0]).toMatchObject({
      scene: null,
      opacity: 0.25,
    });
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'surface.scene',
      'surface.opacity',
    ]);
  });

  it('changes nothing on a surface that is gone', () => {
    const { store } = setup();
    const before = store.getState().project;
    store.commit(setSurfaceScene(id(0xff), null));
    store.commit(setSurfaceOpacity(id(0xff), 0.5));
    expect(store.getState().project).toBe(before);
  });

  it('refuses a scene the project does not have, and an opacity past 100%', () => {
    const { store, surface } = setup();
    expect(store.commit(setSurfaceScene(surface, id(0xee))).ok).toBe(false);
    expect(store.commit(setSurfaceOpacity(surface, 1.5)).ok).toBe(false);
  });
});

describe('duplicates', () => {
  it('copies a surface onto the same output, with the given corners, as one Undo step', () => {
    const { store, arrangement, surface, output, sceneId } = setup();
    store.commit(setSurfaceOpacity(surface, 0.5));
    store.commit(duplicateSurface(surface, id(0xc1), moved));
    expect(arrangement().mappingSurfaces).toHaveLength(2);
    expect(arrangement().mappingSurfaces[1]).toEqual({
      id: id(0xc1),
      name: 'Surface 1 copy',
      outputDestinationId: output,
      corners: moved,
      scene: sceneId,
      opacity: 0.5,
    });
    expect(store.getState().undoStack.at(-1)?.label).toBe('surface.duplicate');
    store.commit(duplicateSurface(surface, id(0xc2), moved));
    expect(arrangement().mappingSurfaces[2]?.name).toBe('Surface 1 copy 2');
    store.undo();
    store.undo();
    expect(arrangement().mappingSurfaces).toHaveLength(1);
  });

  it('copies nothing from a surface that is gone', () => {
    const { store, arrangement } = setup();
    store.commit(duplicateSurface(id(0xff), id(0xc1), moved));
    expect(arrangement().mappingSurfaces).toHaveLength(1);
  });

  it('copies an output with its surfaces, as one Undo step', () => {
    const { store, arrangement, output, surface, sceneId } = setup();
    store.commit(addSurface(output, id(0xb1)));
    store.commit(setCorners(surface, moved));
    store.commit(duplicateOutput(output, id(0xd1), [id(0xd2), id(0xd3)]));
    expect(arrangement().outputDestinations).toEqual([
      { id: output, name: 'Output 1', keepShape: true },
      { id: id(0xd1), name: 'Output 1 copy', keepShape: true },
    ]);
    expect(arrangement().mappingSurfaces.slice(2)).toEqual([
      {
        id: id(0xd2),
        name: 'Surface 1 copy',
        outputDestinationId: id(0xd1),
        corners: moved,
        scene: sceneId,
        opacity: 1,
      },
      {
        id: id(0xd3),
        name: 'Surface 2 copy',
        outputDestinationId: id(0xd1),
        corners: fullFrame(),
        scene: null,
        opacity: 1,
      },
    ]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('output.duplicate');
    store.undo();
    expect(arrangement().outputDestinations).toHaveLength(1);
    expect(arrangement().mappingSurfaces).toHaveLength(2);
  });

  it('copies nothing from an output that is gone, or with too few new IDs', () => {
    const { store, arrangement, output } = setup();
    store.commit(duplicateOutput(id(0xff), id(0xd1), [id(0xd2)]));
    store.commit(duplicateOutput(output, id(0xd1), []));
    expect(arrangement().outputDestinations).toHaveLength(1);
    expect(arrangement().mappingSurfaces).toHaveLength(1);
  });
});

describe('an output’s render size', () => {
  it('is set, refused out of range, and cleared to follow the display', () => {
    const { store } = setup();
    const output = () =>
      store.getState().project.projectionArrangement.outputDestinations[0]!;
    expect(output().renderSize).toBeUndefined();
    expect(output().keepShape).toBe(true);
    store.commit(setRenderSize(output().id, { width: 1280, height: 720 }));
    expect(output().renderSize).toEqual({ width: 1280, height: 720 });
    for (const size of [
      { width: 9000, height: 720 },
      { width: 1280, height: 4321 },
      { width: 63, height: 720 },
      { width: 1280.5, height: 720 },
    ]) {
      expect(store.commit(setRenderSize(output().id, size)).ok).toBe(false);
    }
    store.commit(setRenderSize(output().id, undefined));
    expect(output()).not.toHaveProperty('renderSize');
    store.commit(setKeepShape(output().id, false));
    expect(output().keepShape).toBe(false);
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'output.render.size',
      'output.render.size',
      'output.render.shape',
    ]);
  });

  it('is copied with its output', () => {
    const { store } = setup();
    const outputs = () =>
      store.getState().project.projectionArrangement.outputDestinations;
    const first = outputs()[0]!.id;
    store.commit(setRenderSize(first, { width: 1280, height: 720 }));
    store.commit(setKeepShape(first, false));
    const copy = '00000000-0000-4000-8000-0000000000c1' as never;
    const surface = '00000000-0000-4000-8000-0000000000c2' as never;
    store.commit(duplicateOutput(first, copy, [surface]));
    expect(outputs()[1]).toMatchObject({
      renderSize: { width: 1280, height: 720 },
      keepShape: false,
    });
    store.commit(setRenderSize(copy, { width: 640, height: 360 }));
    expect(outputs()[0]?.renderSize).toEqual({ width: 1280, height: 720 });
  });

  it('is left as it is for an output that is gone', () => {
    const { store } = setup();
    const before = store.getState().project;
    const gone = '00000000-0000-4000-8000-0000000000ee' as never;
    store.commit(setRenderSize(gone, { width: 640, height: 360 }));
    store.commit(setKeepShape(gone, false));
    expect(store.getState().project.projectionArrangement).toEqual(
      before.projectionArrangement,
    );
  });
});

describe('output masks', () => {
  const window: [number, number][] = [
    [0.2, 0.2],
    [0.4, 0.2],
    [0.4, 0.6],
  ];

  it('draws Mask 1, Mask 2 on an output, each one Undo step', () => {
    const { store, arrangement, output } = setup();
    expect(arrangement().outputMasks).toEqual([]);
    store.commit(addMask(output, id(0xe1), window));
    store.commit(addMask(output, id(0xe2), window));
    expect(arrangement().outputMasks[0]).toEqual({
      id: id(0xe1),
      name: 'Mask 1',
      outputDestinationId: output,
      points: window,
      featherPx: 0,
      invert: false,
    });
    expect(arrangement().outputMasks[1]?.name).toBe('Mask 2');
    store.undo();
    expect(arrangement().outputMasks).toHaveLength(1);
  });

  it('adds nothing to an output that is gone, and refuses 2 points', () => {
    const { store, arrangement, output } = setup();
    store.commit(addMask(id(0xff), id(0xe1), window));
    expect(arrangement().outputMasks).toEqual([]);
    expect(store.commit(addMask(output, id(0xe1), window.slice(0, 2))).ok).toBe(
      false,
    );
  });

  it('renames, reshapes, feathers, inverts and deletes a mask', () => {
    const { store, arrangement, output } = setup();
    store.commit(addMask(output, id(0xe1), window));
    store.commit(renameMask(id(0xe1), 'Door'));
    store.commit(setMaskPoints(id(0xe1), [...window, [0.2, 0.6]]));
    store.commit(setMaskFeather(id(0xe1), 24));
    store.commit(setMaskInvert(id(0xe1), true));
    expect(arrangement().outputMasks[0]).toMatchObject({
      name: 'Door',
      points: [...window, [0.2, 0.6]],
      featherPx: 24,
      invert: true,
    });
    expect(store.commit(setMaskFeather(id(0xe1), 201)).ok).toBe(false);
    expect(store.commit(setMaskFeather(id(0xe1), 2.5)).ok).toBe(false);
    store.commit(deleteMask(id(0xe1)));
    expect(arrangement().outputMasks).toEqual([]);
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'outputMask.add',
      'outputMask.name',
      'outputMask.points',
      'outputMask.feather',
      'outputMask.invert',
      'outputMask.delete',
    ]);
  });

  it('keeps the points it was given, and leaves the caller free to change its own list', () => {
    const { store, arrangement, output, surface } = setup();
    const mask: [number, number][] = window.map(([x, y]) => [x, y]);
    const shape: [number, number][] = window.map(([x, y]) => [x, y]);
    store.commit(addMask(output, id(0xe1), window));
    store.commit(setMaskPoints(id(0xe1), mask));
    store.commit(setSurfaceShape(surface, shape));
    for (const list of [mask, shape]) {
      list[0]![0] = 0.5;
      list.push([0.3, 0.3]);
    }
    expect(arrangement().outputMasks[0]?.points).toEqual(window);
    expect(arrangement().mappingSurfaces[0]?.shape).toEqual(window);
  });

  it('goes with its output, and is copied with it', () => {
    const { store, arrangement, output, surface } = setup();
    store.commit(addMask(output, id(0xe1), window));
    store.commit(setMaskFeather(id(0xe1), 12));
    store.commit(duplicateOutput(output, id(0xd1), [id(0xd2)], [id(0xd3)]));
    expect(arrangement().outputMasks[1]).toMatchObject({
      id: id(0xd3),
      name: 'Mask 1',
      outputDestinationId: id(0xd1),
      points: window,
      featherPx: 12,
    });
    store.commit(duplicateOutput(output, id(0xd4), [id(0xd5)]));
    expect(arrangement().outputDestinations).toHaveLength(2);
    store.commit(deleteOutput(output));
    expect(arrangement().outputMasks.map((mask) => mask.id)).toEqual([
      id(0xd3),
    ]);
    expect(arrangement().mappingSurfaces.map((one) => one.id)).not.toContain(
      surface,
    );
  });
});

describe('a surface’s free shape', () => {
  it('sets a free shape in the surface’s square, kept by a copy, and back to Rectangle', () => {
    const { store, arrangement, surface } = setup();
    const triangle: [number, number][] = [
      [0.5, 0],
      [1, 1],
      [0, 1],
    ];
    store.commit(setSurfaceShape(surface, triangle));
    expect(arrangement().mappingSurfaces[0]?.shape).toEqual(triangle);
    store.commit(duplicateSurface(surface, id(0xc1), moved));
    expect(arrangement().mappingSurfaces[1]?.shape).toEqual(triangle);
    store.commit(resetSurface(surface));
    expect(arrangement().mappingSurfaces[0]?.shape).toEqual(triangle);
    store.commit(setSurfaceShape(surface, undefined));
    expect(arrangement().mappingSurfaces[0]).not.toHaveProperty('shape');
    expect(store.getState().undoStack.at(-1)?.label).toBe('surface.shape');
  });
});

describe('an output’s edge blend', () => {
  it('has none until an edge gets a width, then every edge is there, off', () => {
    const { store, arrangement, output } = setup();
    expect(arrangement().outputDestinations[0]).not.toHaveProperty('blend');
    expect(store.commit(setBlendWidth(output, 'right', 200))).toEqual({
      ok: true,
    });
    expect(arrangement().outputDestinations[0]!.blend).toEqual({
      gamma: 2.2,
      left: { widthPx: 0, power: 2 },
      right: { widthPx: 200, power: 2 },
      top: { widthPx: 0, power: 2 },
      bottom: { widthPx: 0, power: 2 },
    });
  });

  it('sets a power and the gamma, each one Undo step', () => {
    const { store, arrangement, output } = setup();
    store.commit(setBlendPower(output, 'top', 3.5));
    store.commit(setBlendGamma(output, 1.8));
    expect(arrangement().outputDestinations[0]!.blend).toMatchObject({
      gamma: 1.8,
      top: { power: 3.5 },
    });
    store.undo();
    expect(arrangement().outputDestinations[0]!.blend).toMatchObject({
      gamma: 2.2,
    });
    store.undo();
    expect(arrangement().outputDestinations[0]).not.toHaveProperty('blend');
  });

  it('refuses a width, power or gamma out of range', () => {
    const { store, output } = setup();
    expect(store.commit(setBlendWidth(output, 'left', 1001)).ok).toBe(false);
    expect(store.commit(setBlendWidth(output, 'left', 1.5)).ok).toBe(false);
    expect(store.commit(setBlendPower(output, 'left', 4.1)).ok).toBe(false);
    expect(store.commit(setBlendGamma(output, 0.9)).ok).toBe(false);
  });

  it('is copied with a duplicated output, not shared', () => {
    const { store, arrangement, output } = setup();
    store.commit(setBlendWidth(output, 'left', 120));
    store.commit(duplicateOutput(output, id(0xb1), [id(0xb2)]));
    const [first, copy] = arrangement().outputDestinations;
    expect(copy!.blend).toEqual(first!.blend);
    store.commit(setBlendWidth(id(0xb1), 'left', 40));
    expect(arrangement().outputDestinations[0]!.blend!.left.widthPx).toBe(120);
  });

  it('does nothing for an output that is gone', () => {
    const { store, arrangement } = setup();
    store.commit(setBlendWidth(id(0xdead), 'left', 50));
    expect(arrangement().outputDestinations.some((o) => 'blend' in o)).toBe(
      false,
    );
  });
});
