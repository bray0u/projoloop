import type { Scene } from '../../domain/project';
import type { CommitResult, ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import {
  pointAtBeat,
  wrapBeat,
  type LaneTarget,
  type PointId,
  type TimelineValue,
} from '../../domain/timeline';
import {
  addPoint,
  changePoints,
  copyPoints,
  deletePoints,
  nudgePoints,
  pastePoints,
  removeLane,
  type PointCopy,
} from '../../domain/timeline-edits';
import {
  copiedPoints,
  duplicatedPoints,
  pastedPoints,
} from '../../domain/timeline-paste';
import type { GlobalClock } from '../audio/global-clock';
import type { SessionStore } from '../app/session-store';
import type { TimelineCommands } from './TimelineLanes';
import { SNAP_BEATS, snapped, type Snap } from './timeline-geometry';
import { laneName, valueAt, valueNow, type LaneRow } from './timeline-rows';
import { NOTHING, type TimelineSelection } from './timeline-selection';

export interface CommandContext {
  scene: Scene;
  store: ProjectStore;
  session: SessionStore;
  clock: Pick<GlobalClock, 'position'> | undefined;
  newId: () => string;
  snap: Snap;
  selection: TimelineSelection;
  onSelect: (selection: TimelineSelection) => void;
  inspect: number | undefined;
  announce: (message: string) => void;
  zoom: (factor: number) => void;
  fit: () => void;
  escape: () => void;
}

export function told(
  result: CommitResult,
  announce: (message: string) => void,
) {
  if (!result.ok) {
    announce(
      text('timeline.announce.refused', { reason: result.reasons.join(' ') }),
    );
  }
  return result;
}

const selectedIds = (selection: TimelineSelection): PointId[] =>
  selection.kind === 'points' ? [...selection.ids] : [];

const selectPoint = (context: CommandContext, id: PointId) => {
  context.onSelect({ kind: 'points', ids: new Set([id]), anchor: id });
};

function addPointTo(
  context: CommandContext,
  target: LaneTarget,
  beat: number,
  value: TimelineValue,
): boolean {
  const { scene, store, announce } = context;
  const id = context.newId() as PointId;
  const result = store.commit(addPoint(scene.id, target, { id, beat, value }));
  if (!told(result, announce).ok) return false;
  selectPoint(context, id);
  return true;
}

function add(
  context: CommandContext,
  ...[row, beat, value]: Parameters<TimelineCommands['add']>
): void {
  const there = pointAtBeat(row.lane, beat);
  if (there) {
    selectPoint(context, there.id);
    return;
  }
  const held = value ?? valueAt(row, beat, context.scene.timeline.cycleBeats);
  addPointTo(context, row.target, beat, held);
}

function addLane(
  context: CommandContext,
  setting: Parameters<TimelineCommands['addLane']>[0],
): void {
  const value = valueNow(setting);
  if (value === undefined) return;
  if (!addPointTo(context, setting.target, 0, value)) return;
  context.announce(
    text('timeline.announce.lane.added', { target: laneName(setting) }),
  );
}

function dropLane(
  context: CommandContext,
  row: Parameters<TimelineCommands['removeLane']>[0],
): void {
  const { scene, store, announce } = context;
  if (!told(store.commit(removeLane(scene.id, row.target)), announce).ok)
    return;
  announce(text('timeline.announce.lane.removed', { target: laneName(row) }));
}

function nudge(context: CommandContext, beats: number): void {
  const { scene, store, selection, announce } = context;
  const ids = selectedIds(selection);
  if (ids.length === 0) return;
  told(store.commit(nudgePoints(scene.id, ids, beats)), announce);
}

function remove(context: CommandContext): void {
  const { scene, store, announce } = context;
  const ids = selectedIds(context.selection);
  if (ids.length === 0) return;
  if (!told(store.commit(deletePoints(scene.id, ids)), announce).ok) return;
  context.onSelect(NOTHING);
  announce(text('timeline.announce.deleted'));
}

function removePoint(
  context: CommandContext,
  ...[lane, point]: Parameters<TimelineCommands['removePoint']>
): void {
  const { scene, store, announce } = context;
  if (lane.points.length < 2) return;
  if (!told(store.commit(deletePoints(scene.id, [point.id])), announce).ok)
    return;
  announce(text('timeline.announce.deleted'));
}

function stepCursor(context: CommandContext, direction: -1 | 1): void {
  const { scene, snap } = context;
  const { cycleBeats: cycle } = scene.timeline;
  const now = context.clock?.position(performance.now()) ?? 0;
  const from = context.inspect ?? wrapBeat(now, cycle);
  const beat = wrapBeat(
    snapped(from, snap, false) + direction * SNAP_BEATS[snap],
    cycle,
  );
  context.session.inspect({ sceneId: scene.id, beat });
}

function copy(context: CommandContext, rows: readonly LaneRow[]): number {
  const lanes = rows.map((row) => ({
    kind: row.target.kind,
    points: row.lane.points,
  }));
  const copied = copiedPoints(lanes, new Set(selectedIds(context.selection)));
  if (typeof copied === 'string') {
    context.announce(text('timeline.announce.copy.lanes'));
    return 0;
  }
  context.session.copyPoints(copied);
  context.announce(counted('timeline.announce.copied', copied.points.length));
  return copied.points.length;
}

function cut(context: CommandContext, rows: readonly LaneRow[]): void {
  const { scene, store, announce } = context;
  const count = copy(context, rows);
  if (count === 0) return;
  const ids = selectedIds(context.selection);
  const edit = deletePoints(scene.id, ids, 'timeline.point.cut');
  if (!told(store.commit(edit), announce).ok) return;
  context.onSelect(NOTHING);
  announce(counted('timeline.announce.cut', count));
}

function commitCopies(
  context: CommandContext,
  label: Parameters<typeof copyPoints>[1],
  copies: readonly [PointCopy, ...PointCopy[]],
): boolean {
  const { scene, store, announce } = context;
  const edit = copyPoints(scene.id, label, copies);
  if (!told(store.commit(edit), announce).ok) return false;
  const ids = new Set(copies.map((entry) => entry.id));
  context.onSelect({ kind: 'points', ids, anchor: copies[0].id });
  return true;
}

function withLeft(said: string, left: number): string {
  if (left === 0) return said;
  const out = text('timeline.announce.paste.left', { count: String(left) });
  return `${said} ${out}`;
}

function duplicate(context: CommandContext): void {
  const { scene, snap, announce } = context;
  const ids = new Set(selectedIds(context.selection));
  const points = scene.timeline.lanes
    .flatMap((lane) => lane.points)
    .filter((point) => ids.has(point.id));
  if (points.length === 0) return;
  const place = { cycle: scene.timeline.cycleBeats, step: SNAP_BEATS[snap] };
  const planned = duplicatedPoints(points, place, context.newId);
  const [first, ...rest] = planned.copies;
  if (!first) {
    announce(text('timeline.announce.duplicate.none'));
    return;
  }
  const copies = [first, ...rest] as const;
  if (!commitCopies(context, 'timeline.point.duplicate', copies)) return;
  const said = counted('timeline.announce.duplicated', copies.length);
  announce(withLeft(said, planned.left));
}

function selectAll(context: CommandContext, rows: readonly LaneRow[]): void {
  const ids = rows.flatMap((row) => row.lane.points.map((point) => point.id));
  const [first] = ids;
  if (first)
    context.onSelect({ kind: 'points', ids: new Set(ids), anchor: first });
}

function counted(
  key:
    | 'timeline.announce.copied'
    | 'timeline.announce.pasted'
    | 'timeline.announce.cut'
    | 'timeline.announce.duplicated',
  count: number,
  target = '',
): string {
  return count === 1
    ? text(`${key}.one`, { target })
    : text(`${key}.many`, { count: String(count), target });
}

function pastedSaying(row: LaneRow, count: number, left: number): string {
  const said = counted('timeline.announce.pasted', count, laneName(row));
  return withLeft(said, left);
}

function paste(context: CommandContext, row: LaneRow | undefined): void {
  const { scene, store, announce } = context;
  const copied = context.session.getState().copied;
  if (!copied || !row) {
    announce(text('timeline.announce.paste.empty'));
    return;
  }
  const at = { cycle: scene.timeline.cycleBeats, at: context.inspect };
  const planned = pastedPoints(copied, row.target.kind, at, context.newId);
  if (!planned.ok) {
    announce(text('timeline.announce.paste.kind', { target: laneName(row) }));
    return;
  }
  const [first] = planned.points;
  if (!first) {
    announce(text('timeline.announce.paste.none'));
    return;
  }
  const edit = pastePoints(scene.id, row.target, planned.points);
  if (!told(store.commit(edit), announce).ok) return;
  const ids = planned.points.map((point) => point.id);
  context.onSelect({ kind: 'points', ids: new Set(ids), anchor: first.id });
  announce(pastedSaying(row, ids.length, planned.left));
}

export function timelineCommands(context: CommandContext): TimelineCommands {
  return {
    add: (row, beat, value) => {
      add(context, row, beat, value);
    },
    addLane: (setting) => {
      addLane(context, setting);
    },
    removeLane: (row) => {
      dropLane(context, row);
    },
    change: (label, changes) => {
      const edit = changePoints(context.scene.id, label, changes);
      told(context.store.commit(edit), context.announce);
    },
    nudge: (beats) => {
      nudge(context, beats);
    },
    remove: () => {
      remove(context);
    },
    removePoint: (lane, point) => {
      removePoint(context, lane, point);
    },
    stepCursor: (direction) => {
      stepCursor(context, direction);
    },
    zoom: context.zoom,
    fit: context.fit,
    escape: context.escape,
    copy: (rows) => {
      copy(context, rows);
    },
    paste: (row) => {
      paste(context, row);
    },
    cut: (rows) => {
      cut(context, rows);
    },
    duplicate: () => {
      duplicate(context);
    },
    copyTo: (copies) => {
      const [first, ...rest] = copies.map((entry) => ({
        ...entry,
        id: context.newId() as PointId,
      }));
      if (first) commitCopies(context, 'timeline.point.copy', [first, ...rest]);
    },
    selectAll: (rows) => {
      selectAll(context, rows);
    },
  };
}
