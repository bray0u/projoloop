import { describe, expect, it } from 'vitest';
import { deleteLayer } from './edits';
import { addEffect, deleteEffect } from './effect-edits';
import { createNewProject } from './new-project';
import type { EffectId } from './project';
import { createProjectStore } from './project-store';
import { duplicateScene } from './scene-edits';
import { sequentialIds } from './test-ids';
import type { PointId } from './timeline';
import {
  addPoint,
  changePoints,
  copyPoints,
  cycleBlockers,
  deletePoints,
  nudgePoints,
  pastePoints,
  removeLane,
  setCycle,
} from './timeline-edits';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const pid = (n: number) => id(n) as PointId;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const scene = () => project().scenes[0]!;
  store.commit(setCycle(scene().id, 16));
  const layer = scene().layers[0]!;
  const opacity = { owner: layer.id, key: 'opacity' } as const;
  return {
    store,
    project,
    scene,
    layer,
    opacity,
    sceneId: scene().id,
    lanes: () => scene().timeline.lanes,
  };
}

describe('pastePoints', () => {
  it('joins the lane in beat order, replacing a point on the same beat, as one Undo step', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xb1), beat: 0, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xb2), beat: 4, value: 1 }),
    );
    const before = store.getState().undoStack.length;
    expect(
      store.commit(
        pastePoints(sceneId, opacity, [
          { id: pid(0xb3), beat: 2, value: 0.5, shape: 'step' },
          { id: pid(0xb4), beat: 4, value: 0.25, shape: 'linear' },
        ]),
      ),
    ).toEqual({ ok: true });
    expect(lanes()[0]!.points).toEqual([
      { id: pid(0xb1), beat: 0, value: 0, shape: 'linear' },
      { id: pid(0xb3), beat: 2, value: 0.5, shape: 'step' },
      { id: pid(0xb4), beat: 4, value: 0.25, shape: 'linear' },
    ]);
    expect(store.getState().undoStack).toHaveLength(before + 1);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.point.paste',
    );
    store.undo();
    expect(lanes()[0]!.points.map((point) => point.id)).toEqual([
      pid(0xb1),
      pid(0xb2),
    ]);
  });

  it('starts the lane when the setting has none', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      pastePoints(sceneId, opacity, [
        { id: pid(0xb3), beat: 2, value: 0.5, shape: 'step' },
      ]),
    );
    expect(lanes()).toEqual([
      {
        target: opacity,
        points: [{ id: pid(0xb3), beat: 2, value: 0.5, shape: 'step' }],
      },
    ]);
  });
});

describe('addPoint', () => {
  it('starts a lane with its first control point, as one Undo step', () => {
    const { store, sceneId, opacity, lanes } = setup();
    expect(
      store.commit(
        addPoint(sceneId, opacity, { id: pid(0xa1), beat: 4, value: 0.5 }),
      ),
    ).toEqual({ ok: true });
    expect(lanes()).toEqual([
      {
        target: opacity,
        points: [{ id: pid(0xa1), beat: 4, value: 0.5, shape: 'linear' }],
      },
    ]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('timeline.point.add');
    store.undo();
    expect(lanes()).toEqual([]);
  });

  it('saves only the setting’s owner and key, whatever the target carries', () => {
    const { store, sceneId, opacity, lanes } = setup();
    const full = {
      ...opacity,
      kind: { type: 'switch' },
      label: 'layer.opacity',
    };
    expect(
      store.commit(
        addPoint(sceneId, full as typeof opacity, {
          id: pid(0xa1),
          beat: 0,
          value: 1,
        }),
      ),
    ).toEqual({ ok: true });
    expect(lanes()[0]!.target).toEqual(opacity);
  });

  it('keeps the lane in beat order', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 8, value: 1 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 2, value: 0 }),
    );
    expect(lanes()[0]!.points.map((point) => point.beat)).toEqual([2, 8]);
  });

  it('adds nothing on a beat that already has a control point', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 8, value: 1 }),
    );
    expect(
      store.commit(
        addPoint(sceneId, opacity, { id: pid(0xa2), beat: 8, value: 0 }),
      ),
    ).toEqual({ ok: true });
    expect(lanes()[0]!.points.map((point) => point.id)).toEqual([pid(0xa1)]);
  });

  it('refuses a value the setting cannot take', () => {
    const { store, sceneId, opacity } = setup();
    expect(
      store.commit(
        addPoint(sceneId, opacity, { id: pid(0xa1), beat: 0, value: 3 }),
      ).ok,
    ).toBe(false);
  });
});

describe('changePoints', () => {
  it('moves, revalues, and reshapes control points in one step, keeping beat order', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 6, value: 1 }),
    );
    store.commit(
      changePoints(sceneId, 'timeline.point.move', [
        { id: pid(0xa1), beat: 10, value: 0.25, shape: 'step' },
      ]),
    );
    expect(lanes()[0]!.points).toEqual([
      { id: pid(0xa2), beat: 6, value: 1, shape: 'linear' },
      { id: pid(0xa1), beat: 10, value: 0.25, shape: 'step' },
    ]);
  });

  it('refuses a move onto another control point of the lane', () => {
    const { store, sceneId, opacity } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 6, value: 1 }),
    );
    expect(
      store.commit(
        changePoints(sceneId, 'timeline.point.move', [
          { id: pid(0xa1), beat: 6 },
        ]),
      ).ok,
    ).toBe(false);
  });
});

describe('nudgePoints', () => {
  it('moves the control points by a number of beats', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(nudgePoints(sceneId, [pid(0xa1)], 0.25));
    expect(lanes()[0]!.points[0].beat).toBe(2.25);
  });

  it('does not move past either end of the cycle', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 15.5, value: 0 }),
    );
    store.commit(nudgePoints(sceneId, [pid(0xa1)], 1));
    expect(lanes()[0]!.points[0].beat).toBe(15.5);
    store.commit(nudgePoints(sceneId, [pid(0xa1)], 0.5));
    expect(lanes()[0]!.points[0].beat).toBe(16);
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 0, value: 0 }),
    );
    store.commit(nudgePoints(sceneId, [pid(0xa2)], -1));
    expect(lanes()[0]!.points[0].beat).toBe(0);
  });
});

describe('deletePoints', () => {
  it('removes control points, and a lane left with none', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 6, value: 1 }),
    );
    store.commit(deletePoints(sceneId, [pid(0xa1)]));
    expect(lanes()[0]!.points.map((point) => point.id)).toEqual([pid(0xa2)]);
    store.commit(deletePoints(sceneId, [pid(0xa2)]));
    expect(lanes()).toEqual([]);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.point.delete',
    );
  });
});

describe('copyPoints', () => {
  function twoPoints() {
    const kit = setup();
    const { store, sceneId, opacity } = kit;
    store.commit(
      addPoint(sceneId, opacity, {
        id: pid(0xc1),
        beat: 0,
        value: 0,
        shape: 'step',
      }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xc2), beat: 2, value: 1 }),
    );
    return kit;
  }

  it('adds each copy on its source’s lane, with its shape, as one Undo step', () => {
    const { store, sceneId, lanes } = twoPoints();
    const before = store.getState().undoStack.length;
    expect(
      store.commit(
        copyPoints(sceneId, 'timeline.point.copy', [
          { from: pid(0xc1), id: pid(0xc3), beat: 1 },
          { from: pid(0xc2), id: pid(0xc4), beat: 3, value: 0.5 },
        ]),
      ),
    ).toEqual({ ok: true });
    expect(lanes()).toHaveLength(1);
    expect(lanes()[0]!.points).toEqual([
      { id: pid(0xc1), beat: 0, value: 0, shape: 'step' },
      { id: pid(0xc3), beat: 1, value: 0, shape: 'step' },
      { id: pid(0xc2), beat: 2, value: 1, shape: 'linear' },
      { id: pid(0xc4), beat: 3, value: 0.5, shape: 'linear' },
    ]);
    expect(store.getState().undoStack).toHaveLength(before + 1);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.point.copy',
    );
  });

  it('replaces a point on a copy’s very beat, a copied one too', () => {
    const { store, sceneId, lanes } = twoPoints();
    store.commit(
      copyPoints(sceneId, 'timeline.point.duplicate', [
        { from: pid(0xc1), id: pid(0xc3), beat: 2 },
        { from: pid(0xc2), id: pid(0xc4), beat: 4 },
      ]),
    );
    expect(lanes()[0]!.points.map((point) => [point.id, point.beat])).toEqual([
      [pid(0xc1), 0],
      [pid(0xc3), 2],
      [pid(0xc4), 4],
    ]);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.point.duplicate',
    );
  });

  it('leaves the lanes alone for a source that is gone', () => {
    const { store, sceneId, lanes } = twoPoints();
    const before = lanes();
    store.commit(
      copyPoints(sceneId, 'timeline.point.copy', [
        { from: pid(0xdd), id: pid(0xc3), beat: 1 },
      ]),
    );
    expect(lanes()).toEqual(before);
  });
});

describe('deletePoints, as a cut', () => {
  it('names its Undo step Cut', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xe1), beat: 0, value: 0 }),
    );
    store.commit(deletePoints(sceneId, [pid(0xe1)], 'timeline.point.cut'));
    expect(lanes()).toEqual([]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('timeline.point.cut');
  });
});

describe('removeLane', () => {
  it('takes one setting off the timeline with all its points, as one Undo step', () => {
    const { store, sceneId, opacity, layer, lanes } = setup();
    const visible = { owner: layer.id, key: 'visible' } as const;
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 6, value: 1 }),
    );
    store.commit(
      addPoint(sceneId, visible, { id: pid(0xa3), beat: 0, value: true }),
    );
    expect(store.commit(removeLane(sceneId, opacity))).toEqual({ ok: true });
    expect(lanes().map((lane) => lane.target)).toEqual([visible]);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.lane.remove',
    );
    store.undo();
    expect(lanes().map((lane) => lane.points.length)).toEqual([2, 1]);
  });

  it('leaves the other lanes alone for a setting that has none', () => {
    const { store, sceneId, opacity, layer, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(removeLane(sceneId, { owner: layer.id, key: 'blend' }));
    expect(lanes()).toHaveLength(1);
  });
});

describe('setCycle', () => {
  it('lengthens the cycle without touching control points', () => {
    const { store, sceneId, opacity, scene } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 12, value: 0 }),
    );
    store.commit(setCycle(sceneId, 32));
    expect(scene().timeline.cycleBeats).toBe(32);
    expect(scene().timeline.lanes[0]!.points[0].beat).toBe(12);
  });

  it('will not shorten past a control point, and names the ones in the way', () => {
    const { store, sceneId, opacity, scene } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 12, value: 0 }),
    );
    expect(cycleBlockers(scene(), 8)).toEqual([
      { target: opacity, point: pid(0xa1), beat: 12 },
    ]);
    store.commit(setCycle(sceneId, 8));
    expect(scene().timeline.cycleBeats).toBe(16);
    expect(cycleBlockers(scene(), 13)).toEqual([]);
  });

  it('shortens to a control point that then sits at the end', () => {
    const { store, sceneId, opacity, scene } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 8, value: 0 }),
    );
    expect(cycleBlockers(scene(), 8)).toEqual([]);
    store.commit(setCycle(sceneId, 8));
    expect(scene().timeline.cycleBeats).toBe(8);
  });
});

describe('setCycle, growing to a whole multiple', () => {
  const beatsAndValues = (lane: {
    points: readonly { beat: number; value: unknown }[];
  }) => lane.points.map((point) => [point.beat, point.value]);

  it('repeats the points in each new length, as one Undo step', () => {
    const { store, sceneId, opacity, scene, lanes } = setup();
    store.commit(setCycle(sceneId, 4));
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 0, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 4, value: 1 }),
    );
    store.commit(setCycle(sceneId, 12, sequentialIds(0xb00)));
    expect(scene().timeline.cycleBeats).toBe(12);
    expect(beatsAndValues(lanes()[0]!)).toEqual([
      [0, 0],
      [3.999, 1],
      [4, 0],
      [7.999, 1],
      [8, 0],
      [12, 1],
    ]);
    expect(new Set(lanes()[0]!.points.map((point) => point.id)).size).toBe(6);
    expect(
      lanes()[0]!
        .points.slice(0, 2)
        .map((point) => point.id),
    ).toEqual([pid(0xa1), pid(0xa2)]);
    store.undo();
    expect(scene().timeline.cycleBeats).toBe(4);
    expect(beatsAndValues(lanes()[0]!)).toEqual([
      [0, 0],
      [4, 1],
    ]);
  });

  it('keeps an end point on the seam when the next copy has no start point', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(setCycle(sceneId, 4));
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 1, value: 0 }),
    );
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa2), beat: 4, value: 1 }),
    );
    store.commit(setCycle(sceneId, 8, sequentialIds(0xb00)));
    expect(beatsAndValues(lanes()[0]!)).toEqual([
      [1, 0],
      [4, 1],
      [5, 0],
      [8, 1],
    ]);
  });

  it('leaves the points as they are for any other length', () => {
    const { store, sceneId, opacity, lanes } = setup();
    store.commit(setCycle(sceneId, 4));
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 1, value: 0 }),
    );
    store.commit(setCycle(sceneId, 6, sequentialIds(0xb00)));
    expect(beatsAndValues(lanes()[0]!)).toEqual([[1, 0]]);
  });
});

describe('lanes follow their settings', () => {
  it('go with a deleted layer, and come back with Undo', () => {
    const { store, sceneId, opacity, layer, lanes } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    store.commit(deleteLayer(layer.id));
    expect(lanes()).toEqual([]);
    store.undo();
    expect(lanes()).toHaveLength(1);
  });

  it('go with a deleted effect', () => {
    const { store, sceneId, layer, lanes } = setup();
    const effect = id(0xe1) as EffectId;
    store.commit(addEffect(layer.id, 'color.adjustment', effect));
    store.commit(
      addPoint(
        sceneId,
        { owner: effect, key: 'amount' },
        { id: pid(0xa1), beat: 2, value: 0 },
      ),
    );
    store.commit(
      addPoint(
        sceneId,
        { owner: layer.id, key: 'opacity' },
        { id: pid(0xa2), beat: 2, value: 0 },
      ),
    );
    expect(store.commit(deleteEffect(effect))).toEqual({ ok: true });
    expect(lanes().map((lane) => lane.target.key)).toEqual(['opacity']);
  });

  it('are copied with a duplicated scene, onto the copied settings', () => {
    const { store, sceneId, opacity, project } = setup();
    store.commit(
      addPoint(sceneId, opacity, { id: pid(0xa1), beat: 2, value: 0 }),
    );
    expect(store.commit(duplicateScene(sceneId, sequentialIds(0xb0)))).toEqual({
      ok: true,
    });
    const copy = project().scenes[1]!;
    expect(copy.timeline.lanes[0]!.target.owner).toBe(copy.layers[0]!.id);
    expect(copy.timeline.lanes[0]!.points[0].id).not.toBe(pid(0xa1));
  });
});
