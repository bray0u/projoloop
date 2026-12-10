import type {
  Lane,
  PointId,
  TargetKind,
  TimelineValue,
} from '../../domain/timeline';
import type { PointChange, PointCopy } from '../../domain/timeline-edits';
import { tidyNumber } from '../ui/field-formats';
import { levelValue, snapped, yLevel, type Snap } from './timeline-geometry';

export interface PointDrag {
  origin: ReadonlyMap<PointId, number>;
  primary: PointId;
  beats: number;
  value: TimelineValue | undefined;
  copy: boolean;
}

const copying = (drag: PointDrag) => drag.copy && drag.beats !== 0;

const source = (id: PointId) => `${id}:source` as PointId;

const clean = (value: number) => Number(tidyNumber(value));

const cleanValue = (value: number) => Number(value.toPrecision(4));

export function keptInside(
  origin: ReadonlyMap<PointId, number>,
  beats: number,
  last: number,
): number {
  const starts = [...origin.values()];
  const low = -Math.min(...starts);
  const high = last - Math.max(...starts);
  return Math.min(high, Math.max(low, beats));
}

export function draggedLanes(
  lanes: readonly Lane[],
  drag: PointDrag | undefined,
): readonly Lane[] {
  if (!drag) return lanes;
  return lanes.map((lane) => {
    if (!lane.points.some((point) => drag.origin.has(point.id))) return lane;
    const sources = copying(drag)
      ? lane.points
          .filter((point) => drag.origin.has(point.id))
          .map((point) => ({ ...point, id: source(point.id) }))
      : [];
    const points = [...lane.points, ...sources]
      .map((point) => {
        const from = drag.origin.get(point.id);
        if (from === undefined) return point;
        return {
          ...point,
          beat: from + drag.beats,
          value:
            point.id === drag.primary && drag.value !== undefined
              ? drag.value
              : point.value,
        };
      })
      .toSorted((a, b) => a.beat - b.beat) as Lane['points'];
    return { ...lane, points };
  });
}

const placed = (drag: PointDrag) =>
  [...drag.origin].map(([id, from]) => ({
    id,
    beat: clean(from + drag.beats),
    ...(id === drag.primary &&
      drag.value !== undefined && {
        value:
          typeof drag.value === 'number' ? cleanValue(drag.value) : drag.value,
      }),
  }));

export function dragChanges(drag: PointDrag): {
  label: 'timeline.point.move' | 'timeline.point.value';
  changes: PointChange[];
} {
  return {
    label: drag.beats === 0 ? 'timeline.point.value' : 'timeline.point.move',
    changes: placed(drag),
  };
}

export function dragCopies(drag: PointDrag): Omit<PointCopy, 'id'>[] {
  if (!copying(drag)) return [];
  return placed(drag).map(({ id, ...copy }) => ({ from: id, ...copy }));
}

export interface Pointer {
  x: number;
  y: number;
  free: boolean;
  lock?: 'time' | 'value' | undefined;
  copy?: boolean;
}

export interface DragFrame {
  ppb: number;
  cycle: number;
  snap: Snap;
  height: number;
  kind: TargetKind | undefined;
}

export function dragStep(
  drag: PointDrag,
  startX: number,
  pointer: Pointer,
  frame: DragFrame,
): PointDrag {
  const start = drag.origin.get(drag.primary) ?? 0;
  const wanted =
    snapped(
      start + (pointer.x - startX) / frame.ppb,
      frame.snap,
      pointer.free,
    ) - start;
  const beats =
    pointer.lock === 'value' ? 0 : keptInside(drag.origin, wanted, frame.cycle);
  const copy = pointer.copy === true;
  const valued = pointer.lock !== 'time' && !(copy && beats === 0);
  const level =
    valued && frame.kind
      ? levelValue(yLevel(pointer.y, frame.height), frame.kind)
      : undefined;
  const value = typeof level === 'number' ? cleanValue(level) : level;
  return { ...drag, beats, value, copy };
}
