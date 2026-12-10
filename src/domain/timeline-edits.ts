import type { Draft } from 'immer';
import type { Edit, EditLabel } from './edits';
import type { Project, Scene, SceneId } from './project';
import {
  asPoints,
  onCycle,
  pointAtBeat,
  targetKey,
  type ControlPoint,
  type LaneTarget,
  type PointId,
  type Shape,
  type TimelineValue,
} from './timeline';

function onTimeline(
  label: EditLabel,
  sceneId: SceneId,
  change: (timeline: Draft<Scene['timeline']>, project: Draft<Project>) => void,
): Edit {
  return {
    label,
    change(project) {
      const scene = project.scenes.find((entry) => entry.id === sceneId);
      if (scene) change(scene.timeline, project);
    },
  };
}

const byBeat = (a: { beat: number }, b: { beat: number }) => a.beat - b.beat;

export function addPoint(
  sceneId: SceneId,
  target: LaneTarget,
  point: { id: PointId; beat: number; value: TimelineValue; shape?: Shape },
): Edit {
  const added: ControlPoint = { shape: 'linear', ...point };
  return onTimeline('timeline.point.add', sceneId, (timeline) => {
    const key = targetKey(target);
    const lane = timeline.lanes.find(
      (entry) => targetKey(entry.target) === key,
    );
    if (!lane) {
      const { owner, key: setting } = target;
      timeline.lanes.push({ target: { owner, key: setting }, points: [added] });
      return;
    }
    if (pointAtBeat(lane, added.beat)) return;
    lane.points.push(added);
    lane.points.sort(byBeat);
  });
}

export function pastePoints(
  sceneId: SceneId,
  target: LaneTarget,
  points: readonly ControlPoint[],
): Edit {
  const beats = new Set(points.map((point) => point.beat));
  return onTimeline('timeline.point.paste', sceneId, (timeline) => {
    const key = targetKey(target);
    const lane = timeline.lanes.find(
      (entry) => targetKey(entry.target) === key,
    );
    const kept = (lane?.points ?? []).filter((point) => !beats.has(point.beat));
    const joined = asPoints([...kept, ...points].sort(byBeat));
    if (!joined) return;
    if (lane) lane.points = joined;
    else {
      const { owner, key: setting } = target;
      timeline.lanes.push({ target: { owner, key: setting }, points: joined });
    }
  });
}

export interface PointChange {
  id: PointId;
  beat?: number;
  value?: TimelineValue;
  shape?: Shape;
}

export function changePoints(
  sceneId: SceneId,
  label: Extract<
    EditLabel,
    'timeline.point.move' | 'timeline.point.value' | 'timeline.point.shape'
  >,
  changes: readonly PointChange[],
): Edit {
  const wanted = new Map(changes.map((change) => [change.id, change]));
  return onTimeline(label, sceneId, (timeline) => {
    for (const lane of timeline.lanes) {
      for (const point of lane.points) {
        const change = wanted.get(point.id);
        if (change) Object.assign(point, { ...change, id: point.id });
      }
      lane.points.sort(byBeat);
    }
  });
}

export function nudgePoints(
  sceneId: SceneId,
  ids: readonly PointId[],
  beats: number,
): Edit {
  const moving = new Set<string>(ids);
  return onTimeline('timeline.point.move', sceneId, (timeline) => {
    const points = timeline.lanes
      .flatMap((lane) => lane.points)
      .filter((point) => moving.has(point.id));
    const inside = points.every((point) =>
      onCycle(point.beat + beats, timeline.cycleBeats),
    );
    if (!inside) return;
    for (const point of points) point.beat += beats;
    for (const lane of timeline.lanes) lane.points.sort(byBeat);
  });
}

export interface PointCopy {
  from: PointId;
  id: PointId;
  beat: number;
  value?: TimelineValue;
}

export function copyPoints(
  sceneId: SceneId,
  label: Extract<EditLabel, 'timeline.point.copy' | 'timeline.point.duplicate'>,
  copies: readonly PointCopy[],
): Edit {
  return onTimeline(label, sceneId, (timeline) => {
    for (const lane of timeline.lanes) {
      const made = copies.flatMap(({ from, ...copy }): ControlPoint[] => {
        const source = lane.points.find((point) => point.id === from);
        return source ? [{ ...source, ...copy }] : [];
      });
      const beats = new Set(made.map((point) => point.beat));
      const kept = lane.points.filter((point) => !beats.has(point.beat));
      const joined = asPoints([...kept, ...made].sort(byBeat));
      if (joined) lane.points = joined;
    }
  });
}

export function deletePoints(
  sceneId: SceneId,
  ids: readonly PointId[],
  label: Extract<
    EditLabel,
    'timeline.point.delete' | 'timeline.point.cut'
  > = 'timeline.point.delete',
): Edit {
  const gone = new Set<string>(ids);
  return onTimeline(label, sceneId, (timeline) => {
    timeline.lanes = timeline.lanes.flatMap((lane) => {
      const points = asPoints(
        lane.points.filter((point) => !gone.has(point.id)),
      );
      return points ? [{ ...lane, points }] : [];
    });
  });
}

export function removeLane(sceneId: SceneId, target: LaneTarget): Edit {
  const key = targetKey(target);
  return onTimeline('timeline.lane.remove', sceneId, (timeline) => {
    timeline.lanes = timeline.lanes.filter(
      (lane) => targetKey(lane.target) !== key,
    );
  });
}

export interface CycleBlocker {
  target: LaneTarget;
  point: PointId;
  beat: number;
}

export function cycleBlockers(
  scene: Pick<Scene, 'timeline'>,
  beats: number,
): CycleBlocker[] {
  return scene.timeline.lanes.flatMap((lane) =>
    lane.points
      .filter((point) => !onCycle(point.beat, beats))
      .map((point) => ({
        target: lane.target,
        point: point.id,
        beat: point.beat,
      })),
  );
}

const SEAM_GAP = 0.001;

export function setCycle(
  sceneId: SceneId,
  beats: number,
  newId?: () => string,
): Edit {
  return onTimeline('timeline.cycle', sceneId, (timeline) => {
    if (cycleBlockers({ timeline }, beats).length > 0) return;
    const times = beats / timeline.cycleBeats;
    if (newId && Number.isInteger(times) && times > 1) {
      for (const lane of timeline.lanes) {
        lane.points =
          asPoints(repeated(lane.points, timeline.cycleBeats, times, newId)) ??
          lane.points;
      }
    }
    timeline.cycleBeats = beats;
  });
}

function repeated(
  points: readonly ControlPoint[],
  cycle: number,
  times: number,
  newId: () => string,
): ControlPoint[] {
  const starts = points.some((point) => point.beat === 0);
  return Array.from({ length: times }, (_, copy) =>
    points.map((point) => {
      const seam = starts && point.beat === cycle && copy < times - 1;
      return {
        ...point,
        id: copy === 0 ? point.id : (newId() as PointId),
        beat: copy * cycle + point.beat - (seam ? SEAM_GAP : 0),
      };
    }),
  ).flat();
}
