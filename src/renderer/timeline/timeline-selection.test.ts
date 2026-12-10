import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import type { Lane, PointId } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import { laneRows } from './timeline-rows';
import {
  clickedPoint,
  joined,
  LANE_ROW,
  laneSelected,
  marqueeSelection,
  NOTHING,
  stillSelected,
  type TimelineSelection,
} from './timeline-selection';
import { setCycle } from '../../domain/timeline-edits';

const pid = (n: number) =>
  `00000000-0000-4000-8000-${String(800 + n).padStart(12, '0')}` as PointId;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(setCycle(store.getState().project.scenes[0]!.id, 16));
  const scene = () => store.getState().project.scenes[0]!;
  const layer = scene().layers[0]!;
  for (const [n, beat] of [
    [1, 0],
    [2, 4],
    [3, 8],
  ] as const) {
    store.commit(
      addPoint(
        scene().id,
        { owner: layer.id, key: 'opacity' },
        {
          id: pid(n),
          beat,
          value: 0,
        },
      ),
    );
  }
  const lane = scene().timeline.lanes[0]!;
  return { store, scene, lane };
}

const points = (selection: TimelineSelection) =>
  selection.kind === 'points' ? [...selection.ids].toSorted() : [];

describe('clickedPoint', () => {
  const plain = { toggle: false, extend: false };

  it('selects the point alone, as the anchor', () => {
    const { lane } = setup();
    const [first] = lane.points;
    expect(clickedPoint(NOTHING, lane, first, plain)).toEqual({
      kind: 'points',
      ids: new Set([pid(1)]),
      anchor: pid(1),
    });
  });

  it('toggles a point in and out with Ctrl', () => {
    const { lane } = setup();
    const [first, second] = lane.points as unknown as Lane['points'][number][];
    const one = clickedPoint(NOTHING, lane, first!, plain);
    const two = clickedPoint(one, lane, second!, {
      toggle: true,
      extend: false,
    });
    expect(points(two)).toEqual([pid(1), pid(2)]);
    const back = clickedPoint(two, lane, first!, {
      toggle: true,
      extend: false,
    });
    expect(back).toMatchObject({ anchor: pid(2) });
    expect(
      clickedPoint(back, lane, second!, { toggle: true, extend: false }),
    ).toBe(NOTHING);
  });

  it('extends along the lane from the anchor with Shift', () => {
    const { lane } = setup();
    const [first, , third] = lane.points as unknown as Lane['points'][number][];
    const one = clickedPoint(NOTHING, lane, first!, plain);
    expect(
      points(clickedPoint(one, lane, third!, { toggle: false, extend: true })),
    ).toEqual([pid(1), pid(2), pid(3)]);
  });
});

describe('laneSelected', () => {
  it('selects every point of the lane, the first as the anchor', () => {
    const { lane } = setup();
    expect(laneSelected(NOTHING, lane, false)).toEqual({
      kind: 'points',
      ids: new Set([pid(1), pid(2), pid(3)]),
      anchor: pid(1),
    });
  });

  it('replaces the selection, or adds to it (Ctrl)', () => {
    const { lane } = setup();
    const other: TimelineSelection = {
      kind: 'points',
      ids: new Set([pid(9)]),
      anchor: pid(9),
    };
    expect(points(laneSelected(other, lane, false))).toEqual(
      [pid(1), pid(2), pid(3)].toSorted(),
    );
    expect(laneSelected(other, lane, true)).toEqual({
      kind: 'points',
      ids: new Set([pid(9), pid(1), pid(2), pid(3)]),
      anchor: pid(9),
    });
    expect(laneSelected(NOTHING, lane, true)).toEqual(
      laneSelected(NOTHING, lane, false),
    );
  });
});

describe('stillSelected', () => {
  it('keeps the selection while its points are there, and drops the gone ones', () => {
    const { scene } = setup();
    const both: TimelineSelection = {
      kind: 'points',
      ids: new Set([pid(1), pid(9)]),
      anchor: pid(9),
    };
    expect(stillSelected(both, scene())).toEqual({
      kind: 'points',
      ids: new Set([pid(1)]),
      anchor: pid(1),
    });
    const present: TimelineSelection = {
      kind: 'points',
      ids: new Set([pid(1)]),
      anchor: pid(1),
    };
    expect(stillSelected(present, scene())).toBe(present);
    expect(
      stillSelected(
        { kind: 'points', ids: new Set([pid(9)]), anchor: pid(9) },
        scene(),
      ),
    ).toBe(NOTHING);
    expect(stillSelected(NOTHING, scene())).toBe(NOTHING);
  });
});

describe('marqueeSelection', () => {
  const view = { ppb: 10, scroll: 160 };

  it('selects the points inside the marquee, in either direction', () => {
    const { scene } = setup();
    const rows = laneRows(scene());
    const { lanes } = scene().timeline;
    const marquee = marqueeSelection(rows, lanes, 16, view, [
      { x: 45, y: LANE_ROW },
      { x: -5, y: 0 },
    ]);
    expect(points(marquee)).toEqual([pid(1), pid(2)]);
  });

  it('holds no point in a box under 4 pixels', () => {
    const { scene } = setup();
    const rows = laneRows(scene());
    expect(
      marqueeSelection(rows, scene().timeline.lanes, 16, view, [
        { x: 40, y: 50 },
        { x: 41, y: 51 },
      ]),
    ).toBe(NOTHING);
  });
});

describe('joined', () => {
  const some = (anchor: number, ...ids: number[]): TimelineSelection => ({
    kind: 'points',
    ids: new Set([anchor, ...ids].map(pid)),
    anchor: pid(anchor),
  });

  it('adds the points to the selection, the anchor kept', () => {
    const both = joined(some(2, 1), some(3, 2));
    expect(points(both)).toEqual([pid(1), pid(2), pid(3)]);
    expect(both).toMatchObject({ anchor: pid(2) });
  });

  it('is the other one when either has nothing', () => {
    const base = some(1);
    expect(joined(base, NOTHING)).toBe(base);
    expect(joined(NOTHING, base)).toBe(base);
    expect(joined(NOTHING, NOTHING)).toBe(NOTHING);
  });
});

describe('edges of the selection', () => {
  const view = { ppb: 10, scroll: 160 };
  const plain = { toggle: false, extend: false };

  it('keeps an anchor that is still there when other points went', () => {
    const { scene } = setup();
    const three: TimelineSelection = {
      kind: 'points',
      ids: new Set([pid(2), pid(1), pid(9)]),
      anchor: pid(1),
    };
    expect(stillSelected(three, scene())).toMatchObject({ anchor: pid(1) });
  });

  it('selects one point on a plain click, even with an anchor', () => {
    const { lane } = setup();
    const [first, , third] = lane.points as unknown as Lane['points'][number][];
    const one = clickedPoint(NOTHING, lane, first!, plain);
    expect(points(clickedPoint(one, lane, third!, plain))).toEqual([pid(3)]);
  });

  it('extends with Shift only as far as the point clicked', () => {
    const { lane } = setup();
    const [first, second] = lane.points as unknown as Lane['points'][number][];
    const one = clickedPoint(NOTHING, lane, first!, plain);
    expect(
      points(clickedPoint(one, lane, second!, { toggle: false, extend: true })),
    ).toEqual([pid(1), pid(2)]);
  });

  const marquee = (
    scene: ReturnType<ReturnType<typeof setup>['scene']>,
    corners: [{ x: number; y: number }, { x: number; y: number }],
  ) =>
    points(
      marqueeSelection(
        laneRows(scene),
        scene.timeline.lanes,
        16,
        view,
        corners,
      ),
    );

  it('treats a box under 4 pixels both ways as a click, even on a point', () => {
    const { scene } = setup();
    expect(
      marquee(scene(), [
        { x: 40, y: 54 },
        { x: 41, y: 55 },
      ]),
    ).toEqual([]);
  });

  it('selects with a box 4 pixels wide, or thin and tall', () => {
    const { scene } = setup();
    expect(
      marquee(scene(), [
        { x: 38, y: 53 },
        { x: 42, y: 55 },
      ]),
    ).toEqual([pid(2)]);
    expect(
      marquee(scene(), [
        { x: 39, y: 52 },
        { x: 41, y: 56 },
      ]),
    ).toEqual([pid(2)]);
    expect(
      marquee(scene(), [
        { x: 39, y: 0 },
        { x: 41, y: 64 },
      ]),
    ).toEqual([pid(2)]);
  });

  it('counts a point on the box’s edge as inside', () => {
    const { scene } = setup();
    expect(
      marquee(scene(), [
        { x: 40, y: 54 },
        { x: 60, y: 60 },
      ]),
    ).toEqual([pid(2)]);
    expect(
      marquee(scene(), [
        { x: 20, y: 40 },
        { x: 40, y: 54 },
      ]),
    ).toEqual([pid(2)]);
  });

  it('finds a second lane’s points one row down', () => {
    const { store, scene } = setup();
    const layer = scene().layers[0]!;
    store.commit(
      addPoint(
        scene().id,
        { owner: layer.source.id, key: 'angle' },
        { id: pid(5), beat: 4, value: 0 },
      ),
    );
    expect(
      marquee(scene(), [
        { x: 30, y: 100 },
        { x: 50, y: 130 },
      ]),
    ).toEqual([pid(5)]);
  });
});
