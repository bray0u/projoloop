import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import type { Corners, MappingSurfaceId, Point } from '../../domain/projection';
import { sequentialIds } from '../../domain/test-ids';
import { flatMesh, pointIndex } from '../../domain/mesh';
import {
  addMask,
  setCorners,
  setMesh,
  setSurfaceShape,
} from '../../domain/map-edits';
import type { MaskDraft, SurfaceDraft } from '../../domain/render-snapshot';
import type { ProjectionState } from '../output/projection-runtime';
import {
  createCornerEditor,
  draftEdit,
  gestureDraft,
  nudgedDraft,
  NUDGE_SETTLE_MS,
} from './corner-editor';

const LEFT: Point = [-1, 0];
const UP: Point = [0, -1];
const RIGHT: Point = [1, 0];
const DOWN: Point = [0, 1];

const full: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

function manualTimers() {
  let pending: { run: () => void; ms: number } | undefined;
  return {
    timers: {
      setTimeout: ((run: () => void, ms: number) => {
        pending = { run, ms };
        return 1;
      }) as unknown as typeof setTimeout,
      clearTimeout: (() => {
        pending = undefined;
      }) as typeof clearTimeout,
    },
    pending: () => pending,
    fire() {
      const due = pending;
      pending = undefined;
      due?.run();
    },
  };
}

function setup(
  resolution?: { width: number; height: number },
  shape?: { width: number; height: number },
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  let draft: ProjectionState['draft'];
  const drafts: ProjectionState['draft'][] = [];
  const runtime = {
    getState: () => ({ draft }) as ProjectionState,
    setDraft(next: ProjectionState['draft']) {
      draft = next;
      drafts.push(next);
    },
  };
  const clock = manualTimers();
  const surfaces = () =>
    store.getState().project.projectionArrangement.mappingSurfaces;
  const masks = () =>
    store.getState().project.projectionArrangement.outputMasks;
  const editor = createCornerEditor({
    store,
    runtime,
    surfaces,
    masks,
    resolution: () => resolution,
    shape: () => shape ?? { width: 1, height: 1 },
    timers: clock.timers,
  });
  return {
    store,
    editor,
    clock,
    drafts,
    draft: () => draft as SurfaceDraft | undefined,
    maskDraft: () => draft as MaskDraft | undefined,
    mask: () => masks()[0]!,
    surface: () => surfaces()[0]!,
    corners: () => surfaces()[0]!.corners,
    edits: () => store.getState().undoStack.length,
  };
}

describe('gestureDraft', () => {
  const wall = 'wall' as MappingSurfaceId;
  const half: Corners = [
    [0, 0],
    [0.5, 0],
    [0.5, 1],
    [0, 1],
  ];
  const onSurface = (draft: unknown) => draft as SurfaceDraft;

  it('moves the dragged corner to the pointer', () => {
    const start = { surfaceId: wall, corners: full };
    expect(
      onSurface(
        gestureDraft({ start, part: { corner: 1 }, from: [1, 0] }, [0.8, 0.1]),
      ).corners[1],
    ).toEqual([0.8, 0.1]);
  });

  it('moves the whole surface by how far the pointer went', () => {
    const start = { surfaceId: wall, corners: full };
    expect(
      onSurface(
        gestureDraft({ start, part: 'all', from: [0.5, 0.25] }, [0.75, 0.5]),
      ).corners[0],
    ).toEqual([0.25, 0.25]);
  });

  it('moves a mesh point to the pointer, in the surface’s square', () => {
    const mesh = flatMesh(2, 1);
    const shape = onSurface(
      gestureDraft(
        {
          start: { surfaceId: wall, corners: half, mesh },
          part: { point: 1 },
          from: [0.25, 0],
        },
        [0.25, 0.2],
      ),
    );
    expect(shape.corners).toBe(half);
    expect(shape.mesh?.points[1]?.[0]).toBeCloseTo(0.5, 9);
    expect(shape.mesh?.points[1]?.[1]).toBeCloseTo(0.2, 9);
    const bare = { surfaceId: wall, corners: half };
    expect(
      gestureDraft(
        { start: bare, part: { point: 1 }, from: [0, 0] },
        [0.3, 0.3],
      ),
    ).toBe(bare);
  });

  it('moves a shape point in the surface’s square', () => {
    const triangle: Point[] = [
      [0.5, 0],
      [1, 1],
      [0, 1],
    ];
    const moved = onSurface(
      gestureDraft(
        {
          start: { surfaceId: wall, corners: half, shape: triangle },
          part: { shape: 0 },
          from: [0.25, 0],
        },
        [0.1, 0.3],
      ),
    );
    expect(moved.shape?.[0]?.[0]).toBeCloseTo(0.2, 9);
    expect(moved.shape?.[0]?.[1]).toBeCloseTo(0.3, 9);
    expect(moved.shape?.[1]).toEqual([1, 1]);
  });

  it('moves a mask point, or the whole mask, on the output', () => {
    const start: MaskDraft = {
      maskId: 'mask' as MaskDraft['maskId'],
      points: [
        [0.2, 0.2],
        [0.4, 0.2],
        [0.4, 0.6],
      ],
    };
    const point = gestureDraft(
      { start, part: { shape: 2 }, from: [0.4, 0.6] },
      [0.5, 0.7],
    ) as MaskDraft;
    expect(point.points[2]).toEqual([0.5, 0.7]);
    const all = gestureDraft(
      { start, part: 'all', from: [0.3, 0.3] },
      [0.4, 0.3],
    ) as MaskDraft;
    expect(all.points[0]?.[0]).toBeCloseTo(0.3, 9);
    expect(all.points[2]?.[1]).toBeCloseTo(0.6, 9);
    expect(
      gestureDraft({ start, part: { corner: 1 }, from: [0, 0] }, [0.5, 0.5]),
    ).toBe(start);
  });
});

describe('nudgedDraft and draftEdit', () => {
  const step = { x: 0.01, y: 0.01 };
  const window: Point[] = [
    [0.2, 0.2],
    [0.4, 0.2],
    [0.4, 0.6],
  ];

  it('builds on a preview of the same target only', () => {
    const surface = setup().surface();
    const preview = nudgedDraft(
      undefined,
      surface,
      { corner: 0 },
      RIGHT,
      step,
    ) as SurfaceDraft;
    expect(preview.corners[0]).toEqual([0.01, 0]);
    const other = { ...surface, id: 'other' as MappingSurfaceId };
    const next = nudgedDraft(preview, other, { corner: 0 }, RIGHT, step);
    expect(next).toMatchObject({ surfaceId: 'other' });
    expect((next as SurfaceDraft).corners[0]).toEqual([0.01, 0]);
  });

  it('moves nothing a target does not have', () => {
    const kit = setup();
    const output =
      kit.store.getState().project.projectionArrangement.outputDestinations[0]!
        .id;
    kit.store.commit(
      addMask(output, '00000000-0000-4000-8000-0000000000e1' as never, window),
    );
    expect(
      nudgedDraft(undefined, kit.mask(), { corner: 0 }, RIGHT, step),
    ).toBeUndefined();
    expect(
      nudgedDraft(undefined, kit.mask(), { point: 0 }, RIGHT, step),
    ).toBeUndefined();
    const crossed = {
      ...kit.surface(),
      corners: [full[0], full[2], full[1], full[3]] as Corners,
      shape: window,
    };
    expect(
      nudgedDraft(undefined, crossed, { shape: 0 }, RIGHT, step),
    ).toBeUndefined();
  });

  it('makes no edit for a mask deleted meanwhile', () => {
    const draft: MaskDraft = {
      maskId: 'gone' as MaskDraft['maskId'],
      points: window,
    };
    expect(draftEdit(draft, [], [])).toBeUndefined();
  });
});

describe('shape and mask points in the editor', () => {
  const window: Point[] = [
    [0.2, 0.2],
    [0.4, 0.2],
    [0.4, 0.6],
  ];
  const masked = () => {
    const kit = setup({ width: 1000, height: 500 });
    const output =
      kit.store.getState().project.projectionArrangement.outputDestinations[0]!
        .id;
    kit.store.commit(
      addMask(output, '00000000-0000-4000-8000-0000000000e1' as never, window),
    );
    return kit;
  };

  it('drags a mask point as one mask edit', () => {
    const { editor, mask, maskDraft, store } = masked();
    editor.start(mask(), { shape: 0 }, [0.2, 0.2]);
    editor.move([0.1, 0.15]);
    expect(maskDraft()?.points[0]).toEqual([0.1, 0.15]);
    expect(mask().points[0]).toEqual([0.2, 0.2]);
    editor.end();
    expect(mask().points[0]).toEqual([0.1, 0.15]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('outputMask.points');
  });

  it('nudges a mask point by display pixels, as one edit after the pause', () => {
    const { editor, mask, clock, store } = masked();
    expect(
      editor.nudge(mask(), { shape: 1 }, { direction: LEFT, large: false }),
    ).toBe(true);
    expect(
      editor.nudge(mask(), { shape: 1 }, { direction: UP, large: true }),
    ).toBe(true);
    clock.fire();
    expect(mask().points[1]?.[0]).toBeCloseTo(0.399, 9);
    expect(mask().points[1]?.[1]).toBeCloseTo(0.18, 9);
    expect(store.getState().undoStack).toHaveLength(2);
  });

  it('drags a shape point as one shape edit; the corners stay', () => {
    const { editor, surface, store } = setup();
    store.commit(
      setSurfaceShape(surface().id, [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]),
    );
    editor.start(surface(), { shape: 1 }, [1, 0]);
    editor.move([0.5, 0]);
    editor.end();
    expect(surface().shape?.[1]).toEqual([0.5, 0]);
    expect(surface().corners).toEqual(full);
    expect(store.getState().undoStack.at(-1)?.label).toBe('surface.shape');
  });

  it('nudges a shape point through the corners’ perspective', () => {
    const { editor, surface, store, clock } = setup({
      width: 1000,
      height: 1000,
    });
    store.commit(
      setCorners(surface().id, [
        [0, 0],
        [0.5, 0],
        [0.5, 1],
        [0, 1],
      ]),
    );
    store.commit(setSurfaceShape(surface().id, window));
    editor.nudge(surface(), { shape: 0 }, { direction: RIGHT, large: true });
    clock.fire();
    expect(surface().shape?.[0]?.[0]).toBeCloseTo(0.22, 9);
  });
});

describe('mesh points in the editor', () => {
  const meshed = () => {
    const kit = setup({ width: 1000, height: 500 });
    kit.store.commit(setMesh(kit.surface().id, flatMesh(2, 2)));
    return kit;
  };
  const center = pointIndex({ columns: 2 }, 1, 1);

  it('drags a point as one mesh edit; corners stay', () => {
    const { editor, surface, store, draft } = meshed();
    editor.start(surface(), { point: center }, [0.5, 0.5]);
    editor.move([0.6, 0.4]);
    expect(draft()?.mesh?.points[center]?.[0]).toBeCloseTo(0.6, 9);
    expect(surface().mesh?.points[center]).toEqual([0.5, 0.5]);
    editor.end();
    expect(surface().mesh?.points[center]?.[0]).toBeCloseTo(0.6, 9);
    expect(surface().mesh?.points[center]?.[1]).toBeCloseTo(0.4, 9);
    expect(surface().corners).toEqual(full);
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'surface.mesh',
      'surface.mesh',
    ]);
  });

  it('nudges a point by display pixels, as one edit after the pause', () => {
    const { editor, surface, clock, store } = meshed();
    expect(
      editor.nudge(
        surface(),
        { point: center },
        { direction: RIGHT, large: false },
      ),
    ).toBe(true);
    expect(
      editor.nudge(
        surface(),
        { point: center },
        { direction: DOWN, large: true },
      ),
    ).toBe(true);
    clock.fire();
    const [x, y] = surface().mesh!.points[center]!;
    expect(x).toBeCloseTo(0.501, 9);
    expect(y).toBeCloseTo(0.52, 9);
    expect(store.getState().undoStack).toHaveLength(2);
  });

  it('carries the mesh along when a corner moves', () => {
    const { editor, surface, store } = meshed();
    editor.start(surface(), { corner: 2 }, [1, 1]);
    editor.move([0.5, 0.5]);
    editor.end();
    expect(surface().mesh).toEqual(flatMesh(2, 2));
    expect(surface().corners[2]).toEqual([0.5, 0.5]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('surface.corners');
  });

  it('leaves a point where it is on corners that show nothing', () => {
    const { editor, surface, store, draft } = meshed();
    store.commit(
      setCorners(surface().id, [
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
      ]),
    );
    expect(
      editor.nudge(
        surface(),
        { point: center },
        { direction: RIGHT, large: false },
      ),
    ).toBe(false);
    expect(draft()).toBeUndefined();
  });
});

describe('the corner editor', () => {
  it('previews a drag, then commits it as one edit', () => {
    const { editor, surface, corners, draft, edits } = setup();
    editor.start(surface(), { corner: 0 }, [0, 0]);
    expect(editor.dragging()).toBe(true);
    editor.move([0.1, 0.1]);
    editor.move([0.2, 0.1]);
    expect(draft()?.corners[0]).toEqual([0.2, 0.1]);
    expect(corners()[0]).toEqual([0, 0]);
    editor.end();
    expect(corners()[0]).toEqual([0.2, 0.1]);
    expect(draft()).toBeUndefined();
    expect(edits()).toBe(1);
    expect(editor.dragging()).toBe(false);
  });

  it('makes no edit for a drag that ends where it started, or a click', () => {
    const { editor, surface, edits } = setup();
    editor.start(surface(), 'all', [0.5, 0.5]);
    editor.move([0.6, 0.5]);
    editor.move([0.5, 0.5]);
    editor.end();
    editor.start(surface(), { corner: 2 }, [1, 1]);
    editor.end();
    expect(edits()).toBe(0);
  });

  it('drops a drag on Escape', () => {
    const { editor, surface, corners, draft, edits } = setup();
    editor.start(surface(), { corner: 0 }, [0, 0]);
    editor.move([0.3, 0.3]);
    expect(editor.cancel()).toBe(true);
    editor.end();
    expect(draft()).toBeUndefined();
    expect(corners()[0]).toEqual([0, 0]);
    expect(edits()).toBe(0);
    expect(editor.cancel()).toBe(false);
  });

  it('keeps a Shift+drag of a corner on the direction it went furthest, in pixels, from where the corner was', () => {
    const { editor, surface, corners } = setup(undefined, {
      width: 1920,
      height: 1080,
    });
    editor.start(surface(), { corner: 2 }, [0.98, 0.98]);
    editor.move([0.85, 0.8], true);
    editor.end();
    expect(corners()[2][0]).toBeCloseTo(0.85, 9);
    expect(corners()[2][1]).toBe(1);
    editor.start(surface(), { corner: 2 }, corners()[2]);
    editor.move([0.8, 0.5], true);
    editor.move([0.8, 0.5]);
    editor.move([0.8, 0.5], true);
    editor.end();
    expect(corners()[2][0]).toBeCloseTo(0.85, 9);
    expect(corners()[2][1]).toBeCloseTo(0.5, 9);
  });

  it('keeps a Shift+drag of the whole surface, or mask, on one direction', () => {
    const { editor, surface, corners, store, mask } = setup();
    editor.start(surface(), 'all', [0.2, 0.8]);
    editor.move([0.3, 0.82], true);
    editor.end();
    expect(corners()[0][0]).toBeCloseTo(0.1, 9);
    expect(corners()[0][1]).toBe(0);
    const output =
      store.getState().project.projectionArrangement.outputDestinations[0]!.id;
    store.commit(
      addMask(output, '00000000-0000-4000-8000-0000000000e1' as never, [
        [0.2, 0.2],
        [0.4, 0.2],
        [0.3, 0.4],
      ]),
    );
    editor.start(mask(), 'all', [0.3, 0.3]);
    editor.move([0.31, 0.5], true);
    editor.end();
    expect(mask().points[0]?.[0]).toBe(0.2);
    expect(mask().points[0]?.[1]).toBeCloseTo(0.4, 9);
  });

  it('says a drag runs from the press, before any move', () => {
    const { editor, surface } = setup();
    expect(editor.dragging()).toBe(false);
    editor.start(surface(), { corner: 0 }, [0, 0]);
    expect(editor.dragging()).toBe(true);
    expect(editor.cancel()).toBe(false);
    expect(editor.dragging()).toBe(false);
  });

  it('ignores moves with no drag', () => {
    const { editor, drafts } = setup();
    editor.move([0.5, 0.5]);
    editor.end();
    expect(drafts).toEqual([]);
  });

  it('nudges by display pixels and commits the whole run as one edit after a pause', () => {
    const { editor, surface, corners, clock, edits } = setup({
      width: 100,
      height: 50,
    });
    expect(
      editor.nudge(surface(), { corner: 2 }, { direction: LEFT, large: false }),
    ).toBe(true);
    expect(
      editor.nudge(surface(), { corner: 2 }, { direction: UP, large: true }),
    ).toBe(true);
    expect(clock.pending()?.ms).toBe(NUDGE_SETTLE_MS);
    expect(edits()).toBe(0);
    clock.fire();
    expect(corners()[2]).toEqual([0.99, 0.8]);
    expect(edits()).toBe(1);
  });

  it.each([
    ['right', RIGHT, [0.001, 0]],
    ['down', DOWN, [0, 0.001]],
  ] as const)(
    'nudges %s by a thousandth without a display',
    (_, direction, expected) => {
      const { editor, surface, draft } = setup();
      editor.nudge(surface(), { corner: 0 }, { direction, large: false });
      expect(draft()?.corners[0]).toEqual(expected);
    },
  );

  it('commits a nudge run at once when focus leaves, and Escape drops one', () => {
    const { editor, surface, corners, clock, edits } = setup();
    editor.nudge(surface(), { corner: 0 }, { direction: RIGHT, large: false });
    editor.commit();
    expect(clock.pending()).toBeUndefined();
    expect(edits()).toBe(1);
    editor.nudge(surface(), { corner: 0 }, { direction: RIGHT, large: false });
    expect(editor.cancel()).toBe(true);
    expect(clock.pending()).toBeUndefined();
    expect(corners()[0]).toEqual([0.001, 0]);
  });

  it('does not commit on focus loss in the middle of a drag', () => {
    const { editor, surface, edits } = setup();
    editor.start(surface(), { corner: 0 }, [0, 0]);
    editor.move([0.2, 0.2]);
    editor.commit();
    expect(edits()).toBe(0);
    editor.end();
    expect(edits()).toBe(1);
  });

  it('commits a nudge run before a drag starts', () => {
    const { editor, surface, edits } = setup();
    editor.nudge(surface(), { corner: 0 }, { direction: RIGHT, large: false });
    editor.start(surface(), { corner: 1 }, [1, 0]);
    expect(edits()).toBe(1);
  });

  it('commits nothing for a surface deleted meanwhile', () => {
    const { store, editor, surface, edits } = setup();
    const gone = '00000000-0000-4000-8000-0000000000ee' as MappingSurfaceId;
    editor.nudge(
      { ...surface(), id: gone },
      { corner: 0 },
      { direction: RIGHT, large: false },
    );
    editor.commit();
    expect(edits()).toBe(0);
    expect(
      store.getState().project.projectionArrangement.mappingSurfaces,
    ).toHaveLength(1);
  });
});
