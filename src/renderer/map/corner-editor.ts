import {
  setCorners,
  setMaskPoints,
  setMesh,
  setSurfaceShape,
} from '../../domain/map-edits';
import { movePoint, placedPoints, squarePoint } from '../../domain/mesh';
import type { ProjectStore } from '../../domain/project-store';
import type {
  MappingSurface,
  OutputMask,
  Point,
} from '../../domain/projection';
import type {
  MapDraft,
  MaskDraft,
  SurfaceDraft,
} from '../../domain/render-snapshot';
import { moveShapePoint, placedShape } from '../../domain/shape';
import type { Edit } from '../../domain/edits';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { lockedShift } from '../ui/binds';
import {
  clampPoint,
  moveAll,
  type Nudge,
  nudgeStep,
  shiftAll,
} from './map-model';

export const NUDGE_SETTLE_MS = 600;

export type Target = MappingSurface | OutputMask;

export type PointPart =
  { corner: number } | { point: number } | { shape: number };

export type Part = PointPart | 'all';

interface Gesture {
  start: MapDraft;
  part: Part;
  from: Point;
}

const isMask = (target: Target): target is OutputMask => 'points' in target;

export function draftOf(target: Target): MapDraft {
  if (isMask(target)) return { maskId: target.id, points: target.points };
  const { id, corners, mesh, shape } = target;
  return { surfaceId: id, corners, mesh, shape };
}

const sameTarget = (draft: MapDraft | undefined, target: Target) =>
  draft !== undefined &&
  ('maskId' in draft ? draft.maskId : draft.surfaceId) === target.id;

function placeOf(draft: MapDraft, part: PointPart): Point | undefined {
  if ('maskId' in draft) {
    return 'shape' in part ? draft.points[part.shape] : undefined;
  }
  if ('corner' in part) return draft.corners[part.corner];
  if ('point' in part) {
    return placedPoints(draft.corners, draft.mesh)?.[part.point];
  }
  return draft.shape && placedShape(draft.corners, draft.shape)?.[part.shape];
}

function surfaceWith(
  draft: SurfaceDraft,
  part: PointPart,
  place: Point,
): SurfaceDraft {
  if ('corner' in part) {
    return {
      ...draft,
      corners: draft.corners.map((corner, at) =>
        at === part.corner ? clampPoint(place) : corner,
      ) as SurfaceDraft['corners'],
    };
  }
  const square = squarePoint(draft.corners, place);
  if (!square) return draft;
  if ('point' in part) {
    return draft.mesh
      ? {
          ...draft,
          mesh: movePoint(draft.mesh, part.point, clampPoint(square)),
        }
      : draft;
  }
  return draft.shape
    ? {
        ...draft,
        shape: moveShapePoint(draft.shape, part.shape, clampPoint(square)),
      }
    : draft;
}

export function withPlace(
  draft: MapDraft,
  part: PointPart,
  place: Point,
): MapDraft {
  if (!('maskId' in draft)) return surfaceWith(draft, part, place);
  if (!('shape' in part)) return draft;
  return {
    ...draft,
    points: moveShapePoint(draft.points, part.shape, clampPoint(place)),
  };
}

export function gestureDraft(
  gesture: Pick<Gesture, 'start' | 'part' | 'from'>,
  [x, y]: Point,
): MapDraft {
  const { start, part, from } = gesture;
  if (part !== 'all') return withPlace(start, part, [x, y]);
  const dx = x - from[0];
  const dy = y - from[1];
  return 'maskId' in start
    ? { ...start, points: shiftAll(start.points, dx, dy) }
    : { ...start, corners: moveAll(start.corners, dx, dy) };
}

export function lockedPoint(
  { start, part, from }: Pick<Gesture, 'start' | 'part' | 'from'>,
  [x, y]: Point,
  shape: { width: number; height: number },
): Point {
  const origin = (part === 'all' ? undefined : placeOf(start, part)) ?? from;
  const [dx, dy] = lockedShift([
    (x - origin[0]) * shape.width,
    (y - origin[1]) * shape.height,
  ]);
  return [origin[0] + dx / shape.width, origin[1] + dy / shape.height];
}

export function nudgedDraft(
  draft: MapDraft | undefined,
  target: Target,
  part: PointPart,
  direction: Point,
  step: { x: number; y: number },
): MapDraft | undefined {
  const base = sameTarget(draft, target) && draft ? draft : draftOf(target);
  const place = placeOf(base, part);
  if (!place) return draft;
  return withPlace(base, part, [
    place[0] + direction[0] * step.x,
    place[1] + direction[1] * step.y,
  ]);
}

const same = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other);

function maskEdit(
  draft: MaskDraft,
  masks: readonly OutputMask[],
): Edit | undefined {
  const committed = masks.find((mask) => mask.id === draft.maskId);
  return committed && !same(draft.points, committed.points)
    ? setMaskPoints(draft.maskId, draft.points)
    : undefined;
}

function surfaceEdit(
  draft: SurfaceDraft,
  surfaces: readonly MappingSurface[],
): Edit | undefined {
  const committed = surfaces.find((surface) => surface.id === draft.surfaceId);
  if (!same(draft.corners, committed?.corners)) {
    return setCorners(draft.surfaceId, draft.corners);
  }
  if (!same(draft.mesh, committed?.mesh)) {
    return setMesh(draft.surfaceId, draft.mesh);
  }
  return same(draft.shape, committed?.shape)
    ? undefined
    : setSurfaceShape(draft.surfaceId, draft.shape);
}

export function draftEdit(
  draft: MapDraft | undefined,
  surfaces: readonly MappingSurface[],
  masks: readonly OutputMask[] = [],
): Edit | undefined {
  if (!draft) return undefined;
  return 'maskId' in draft
    ? maskEdit(draft, masks)
    : surfaceEdit(draft, surfaces);
}

export interface CornerEditor {
  start(target: Target, part: Part, point: Point): void;
  move(point: Point, locked?: boolean): void;
  end(): void;
  dragging(): boolean;
  nudge(target: Target, part: PointPart, nudge: Nudge): boolean;
  commit(): void;
  cancel(): boolean;
}

export function createCornerEditor(options: {
  store: ProjectStore;
  runtime: Pick<ProjectionRuntime, 'getState' | 'setDraft'>;
  surfaces: () => readonly MappingSurface[];
  masks: () => readonly OutputMask[];
  resolution: () => { width: number; height: number } | undefined;
  shape: () => { width: number; height: number };
  timers?: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>;
}): CornerEditor {
  const { store, runtime, surfaces, masks, resolution, shape } = options;
  const timers = options.timers ?? globalThis;
  let gesture: Gesture | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stopTimer(): void {
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = undefined;
  }

  function commit(): void {
    stopTimer();
    const edit = draftEdit(runtime.getState().draft, surfaces(), masks());
    runtime.setDraft(undefined);
    if (edit) store.commit(edit);
  }

  return {
    start(target, part, point) {
      commit();
      gesture = { start: draftOf(target), part, from: point };
    },
    move(point, locked) {
      if (!gesture) return;
      const to = locked ? lockedPoint(gesture, point, shape()) : point;
      runtime.setDraft(gestureDraft(gesture, to));
    },
    end() {
      if (!gesture) return;
      gesture = undefined;
      commit();
    },
    dragging: () => gesture !== undefined,
    nudge(target, part, { direction, large }) {
      const next = nudgedDraft(
        runtime.getState().draft,
        target,
        part,
        direction,
        nudgeStep(resolution(), large),
      );
      if (!next) return false;
      runtime.setDraft(next);
      stopTimer();
      timer = timers.setTimeout(commit, NUDGE_SETTLE_MS);
      return true;
    },
    commit() {
      if (!gesture) commit();
    },
    cancel() {
      stopTimer();
      gesture = undefined;
      const had = runtime.getState().draft !== undefined;
      runtime.setDraft(undefined);
      return had;
    },
  };
}
