import type { Scene } from '../../domain/project';
import {
  targetKey,
  type ControlPoint,
  type Lane,
  type PointId,
} from '../../domain/timeline';
import { beatX, levelOf, levelY, type View } from './timeline-geometry';
import type { LaneRow } from './timeline-rows';

export type TimelineSelection =
  | { kind: 'none' }
  | { kind: 'points'; ids: ReadonlySet<PointId>; anchor: PointId };

export const NOTHING: TimelineSelection = { kind: 'none' };

export function stillSelected(
  selection: TimelineSelection,
  scene: Pick<Scene, 'timeline'>,
): TimelineSelection {
  if (selection.kind !== 'points') return selection;
  const present = new Set<string>(
    scene.timeline.lanes.flatMap((lane) =>
      lane.points.map((point) => point.id),
    ),
  );
  const ids = new Set([...selection.ids].filter((id) => present.has(id)));
  if (ids.size === 0) return NOTHING;
  if (ids.size === selection.ids.size) return selection;
  const [first] = ids;
  return {
    kind: 'points',
    ids,
    anchor: ids.has(selection.anchor) || !first ? selection.anchor : first,
  };
}

export function clickedPoint(
  selection: TimelineSelection,
  lane: Lane,
  point: ControlPoint,
  modifiers: { toggle: boolean; extend: boolean },
): TimelineSelection {
  const current = selection.kind === 'points' ? selection : undefined;
  if (modifiers.toggle && current) return toggledPoint(current, point);
  const anchor =
    current && lane.points.find((entry) => entry.id === current.anchor);
  if (modifiers.extend && anchor) return pointRange(lane, anchor, point);
  return { kind: 'points', ids: new Set([point.id]), anchor: point.id };
}

export function laneSelected(
  selection: TimelineSelection,
  lane: Lane,
  add: boolean,
): TimelineSelection {
  const ids = lane.points.map((point) => point.id);
  if (add && selection.kind === 'points') {
    return { ...selection, ids: new Set([...selection.ids, ...ids]) };
  }
  return { kind: 'points', ids: new Set(ids), anchor: lane.points[0].id };
}

type PointsSelection = Extract<TimelineSelection, { kind: 'points' }>;

function toggledPoint(
  current: PointsSelection,
  point: ControlPoint,
): TimelineSelection {
  const ids = new Set(current.ids);
  if (!ids.delete(point.id)) ids.add(point.id);
  const [first] = ids;
  if (!first) return NOTHING;
  const anchor = ids.has(current.anchor) ? current.anchor : first;
  return { kind: 'points', ids, anchor };
}

function pointRange(
  lane: Lane,
  anchor: ControlPoint,
  point: ControlPoint,
): TimelineSelection {
  const from = Math.min(anchor.beat, point.beat);
  const to = Math.max(anchor.beat, point.beat);
  const ids = lane.points
    .filter((entry) => entry.beat >= from && entry.beat <= to)
    .map((entry) => entry.id);
  return { kind: 'points', ids: new Set(ids), anchor: anchor.id };
}

export const LANE_ROW = 64;

export interface CanvasPx {
  x: number;
  y: number;
}

export function joined(
  base: TimelineSelection,
  more: TimelineSelection,
): TimelineSelection {
  if (base.kind !== 'points') return more;
  if (more.kind !== 'points') return base;
  return { ...base, ids: new Set([...base.ids, ...more.ids]) };
}

export function marqueeSelection(
  rows: readonly LaneRow[],
  lanes: readonly Lane[],
  cycle: number,
  view: View,
  corners: [CanvasPx, CanvasPx],
): TimelineSelection {
  const box = boxOf(corners);
  if (box.right - box.left < 4 && box.bottom - box.top < 4) return NOTHING;
  const ids = rows.flatMap((row, index) =>
    pointsInBox(row, lanes, { top: index * LANE_ROW, cycle, view }, box),
  );
  const [first] = ids;
  return first ? { kind: 'points', ids: new Set(ids), anchor: first } : NOTHING;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function boxOf([from, to]: [CanvasPx, CanvasPx]): Box {
  return {
    left: Math.min(from.x, to.x),
    right: Math.max(from.x, to.x),
    top: Math.min(from.y, to.y),
    bottom: Math.max(from.y, to.y),
  };
}

function pointsInBox(
  row: LaneRow,
  lanes: readonly Lane[],
  place: { top: number; cycle: number; view: View },
  box: Box,
): PointId[] {
  const lane = lanes.find((entry) => targetKey(entry.target) === row.key);
  return (lane?.points ?? [])
    .filter((point) => {
      const x = beatX(point.beat, place.cycle, place.view);
      const level = levelOf(point.value, row.target.kind);
      const y = place.top + levelY(level, LANE_ROW);
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    })
    .map((point) => point.id);
}
