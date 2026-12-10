import {
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import type { EditLabel } from '../../domain/edits';
import type { Scene } from '../../domain/project';
import { text } from '../../domain/strings';
import {
  onCycle,
  targetKey,
  type ControlPoint,
  type Lane,
  type TimelineValue,
} from '../../domain/timeline';
import type { PointChange, PointCopy } from '../../domain/timeline-edits';
import type { MarkerRefs } from './markers';
import {
  beatNumber,
  beatX,
  curvePath,
  levelNumber,
  levelOf,
  levelY,
  snapped,
  SNAP_BEATS,
  xBeat,
  yLevel,
  type Snap,
  type View,
} from './timeline-geometry';
import {
  laneName,
  valueAt,
  valueText,
  type LaneRow,
  type Setting,
} from './timeline-rows';
import {
  clickedPoint,
  LANE_ROW,
  type CanvasPx,
  type TimelineSelection,
} from './timeline-selection';
import { local, useLanesDrag, type LanesDrag } from './use-lanes-drag';
import type { AppKeyId } from '../../domain/app-keys';
import { heldFor, keysOf, pressed, pressedIn } from '../ui/binds';

export interface TimelineCommands {
  add: (row: LaneRow, beat: number, value?: TimelineValue) => void;
  addLane: (setting: Setting) => void;
  removeLane: (row: LaneRow) => void;
  change: (
    label: Extract<EditLabel, 'timeline.point.move' | 'timeline.point.value'>,
    changes: PointChange[],
  ) => void;
  nudge: (beats: number) => void;
  remove: () => void;
  removePoint: (lane: Lane, point: ControlPoint) => void;
  stepCursor: (direction: -1 | 1) => void;
  zoom: (factor: number) => void;
  fit: () => void;
  escape: () => void;
  copy: (rows: readonly LaneRow[]) => void;
  paste: (row: LaneRow | undefined) => void;
  cut: (rows: readonly LaneRow[]) => void;
  duplicate: () => void;
  copyTo: (copies: readonly Omit<PointCopy, 'id'>[]) => void;
  selectAll: (rows: readonly LaneRow[]) => void;
}

export interface TimelineLanesProps {
  scene: Scene;
  rows: readonly LaneRow[];
  view: View;
  width: number;
  snap: Snap;
  selection: TimelineSelection;
  onSelect: (selection: TimelineSelection) => void;
  focused: number;
  onFocusRow: (index: number) => void;
  inspect: number | undefined;
  markers: MarkerRefs;
  commands: TimelineCommands;
  areaRef: (element: HTMLDivElement | null) => void;
  helpId: string;
  announce: (message: string) => void;
}

type CanvasKey = (props: TimelineLanesProps, chord: number) => void;

const sign = (chord: number) => (chord === 0 ? -1 : 1);

const CANVAS_KEYS = {
  'timeline.cursor': ({ commands }, chord) => {
    commands.stepCursor(sign(chord));
  },
  'timeline.lane': ({ focused, onFocusRow, rows }, chord) => {
    const next = focused + sign(chord);
    onFocusRow(Math.max(0, Math.min(rows.length - 1, next)));
  },
  'timeline.delete': ({ commands }) => {
    commands.remove();
  },
  'timeline.zoom.in': ({ commands }) => {
    commands.zoom(1.5);
  },
  'timeline.zoom.out': ({ commands }) => {
    commands.zoom(1 / 1.5);
  },
  'timeline.fit': ({ commands }) => {
    commands.fit();
  },
  'timeline.add': ({ rows, focused, commands, inspect }) => {
    const row = rows[focused];
    if (row) commands.add(row, inspect ?? 0);
  },
  'timeline.nudge': ({ commands, snap }, chord) => {
    commands.nudge(sign(chord) * SNAP_BEATS[snap]);
  },
  'timeline.nudge.beat': ({ commands }, chord) => {
    commands.nudge(sign(chord));
  },
} satisfies Partial<Record<AppKeyId, CanvasKey>>;

const CANVAS_KEY_IDS = keysOf(CANVAS_KEYS);

function canvasKeys(
  event: KeyboardEvent,
  props: TimelineLanesProps,
): (() => void) | undefined {
  const found = pressedIn(event, CANVAS_KEY_IDS);
  if (!found) return undefined;
  const onPoint = event.target !== event.currentTarget;
  if (found.id === 'timeline.add' && onPoint) return undefined;
  const key: CanvasKey = CANVAS_KEYS[found.id];
  return () => {
    key(props, found.chord);
  };
}

function LaneContent({
  row,
  lane,
  props,
  drag,
}: {
  row: LaneRow;
  lane: Lane;
  props: TimelineLanesProps;
  drag: LanesDrag;
}) {
  const { scene, view, width, selection, onSelect } = props;
  const { cycleBeats: cycle } = scene.timeline;
  const selected = (id: string) =>
    selection.kind === 'points' && selection.ids.has(id as never);
  return (
    <>
      <svg
        className="lane-curve"
        width={width}
        height={LANE_ROW}
        aria-hidden="true"
      >
        <path
          d={curvePath(lane, row.target.kind, cycle, view, {
            width,
            height: LANE_ROW,
          })}
        />
      </svg>
      {lane.points.map((point) => (
        <button
          key={point.id}
          type="button"
          className="control-point"
          aria-pressed={selected(point.id)}
          aria-label={text('timeline.point', {
            target: laneName(row),
            beat: beatNumber(point.beat),
            value: valueText(point.value, row.target),
          })}
          data-tip={valueText(point.value, row.target)}
          data-tip-live=""
          style={{
            left: beatX(point.beat, cycle, view),
            top: levelY(levelOf(point.value, row.target.kind), LANE_ROW),
          }}
          onClick={(event) => {
            if (event.detail !== 0) return;
            onSelect(
              clickedPoint(selection, lane, point, {
                toggle: heldFor(event, 'timeline.point.toggle'),
                extend: heldFor(event, 'timeline.point.range'),
              }),
            );
          }}
          onPointerDown={(event) => {
            drag.point.down(event, row, lane, point);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
          }}
          onDragStart={(event) => {
            event.preventDefault();
          }}
        />
      ))}
    </>
  );
}

interface AddSpot {
  beat: number;
  value: TimelineValue;
  x: number;
  y: number;
}

function spotAt(
  row: LaneRow,
  beat: number,
  value: TimelineValue,
  props: TimelineLanesProps,
): AddSpot {
  return {
    beat,
    value,
    x: beatX(beat, props.scene.timeline.cycleBeats, props.view),
    y: levelY(levelOf(value, row.target.kind), LANE_ROW),
  };
}

function addSpot(
  at: CanvasPx,
  free: boolean,
  row: LaneRow,
  props: TimelineLanesProps,
  lanes: readonly Lane[],
): AddSpot | undefined {
  const { scene, view, snap } = props;
  const { cycleBeats: cycle } = scene.timeline;
  const beat = snapped(xBeat(at.x, cycle, view), snap, free);
  if (!onCycle(beat, cycle)) return undefined;
  const { kind } = row.target;
  const lane =
    lanes.find((entry) => targetKey(entry.target) === row.key) ?? row.lane;
  if (lane.points.some((point) => Math.abs(point.beat - beat) < 1e-9))
    return undefined;
  const value =
    kind.type === 'number'
      ? Number(levelNumber(yLevel(at.y, LANE_ROW), kind.spec).toPrecision(4))
      : valueAt({ ...row, lane }, beat, cycle);
  return spotAt(row, beat, value, props);
}

function addAt(
  event: MouseEvent<HTMLDivElement>,
  row: LaneRow,
  props: TimelineLanesProps,
  lanes: readonly Lane[],
): void {
  const at = local(event, event.currentTarget);
  const free = heldFor(event, 'timeline.add.free');
  const spot = addSpot(at, free, row, props, lanes);
  if (spot) props.commands.add(row, spot.beat, spot.value);
}

function AddGhost({ spot, byKey }: { spot: AddSpot; byKey?: boolean }) {
  return (
    <span
      className={byKey ? 'add-ghost by-key' : 'add-ghost'}
      style={{ left: spot.x, top: spot.y }}
      aria-hidden="true"
    />
  );
}

interface Hover {
  key: string;
  at: CanvasPx;
  free: boolean;
}

export const LANE_INKS = 6;

export const inkClass = (index: number): string =>
  `ink-${String((index % LANE_INKS) + 1)}`;

function rowSpots(
  row: LaneRow,
  isFocused: boolean,
  props: TimelineLanesProps,
  drag: LanesDrag,
  hover: Hover | undefined,
) {
  const lane =
    drag.lanes.find((entry) => targetKey(entry.target) === row.key) ?? row.lane;
  const pointed =
    hover?.key === row.key && !drag.dragging
      ? addSpot(hover.at, hover.free, row, props, drag.lanes)
      : undefined;
  const { inspect } = props;
  const keyed =
    isFocused && inspect !== undefined
      ? spotAt(
          row,
          inspect,
          valueAt({ ...row, lane }, inspect, props.scene.timeline.cycleBeats),
          props,
        )
      : undefined;
  return { lane, pointed, keyed };
}

function hoverOf(event: PointerEvent<HTMLDivElement>, row: LaneRow) {
  return event.target === event.currentTarget
    ? {
        key: row.key,
        at: local(event, event.currentTarget),
        free: heldFor(event, 'timeline.add.free'),
      }
    : undefined;
}

function CanvasRow({
  row,
  index,
  props,
  drag,
  hover,
  onHover,
}: {
  row: LaneRow;
  index: number;
  props: TimelineLanesProps;
  drag: LanesDrag;
  hover: Hover | undefined;
  onHover: (hover: Hover | undefined) => void;
}) {
  const isFocused = index === props.focused;
  const focused = isFocused ? ' focused' : '';
  const { lane, pointed, keyed } = rowSpots(row, isFocused, props, drag, hover);
  return (
    <div
      className={`timeline-row ${inkClass(index)}${focused}`}
      style={{ top: index * LANE_ROW, height: LANE_ROW }}
      onPointerDown={drag.empty.down}
      onPointerMove={(event) => {
        drag.empty.move(event);
        onHover(hoverOf(event, row));
      }}
      onPointerLeave={() => {
        onHover(undefined);
      }}
      onPointerUp={(event) => {
        drag.empty.up(event, () => {
          if (event.target === event.currentTarget)
            addAt(event, row, props, drag.lanes);
        });
      }}
    >
      <LaneContent row={row} lane={lane} props={props} drag={drag} />
      {pointed && <AddGhost spot={pointed} />}
      {keyed && <AddGhost spot={keyed} byKey />}
    </div>
  );
}

function CycleBounds({
  cycle,
  view,
  width,
}: {
  cycle: number;
  view: View;
  width: number;
}) {
  const start = beatX(0, cycle, view);
  const end = beatX(cycle, cycle, view);
  return (
    <>
      <div className="timeline-faded" style={{ width: Math.max(0, start) }} />
      <div
        className="timeline-faded"
        style={{ left: end, width: Math.max(0, width - end) }}
      />
      <span className="cycle-seam" style={{ left: start }} aria-hidden="true" />
      <span className="cycle-seam" style={{ left: end }} aria-hidden="true" />
    </>
  );
}

function Overlays({
  props,
  drag,
}: {
  props: TimelineLanesProps;
  drag: LanesDrag;
}) {
  const { inspect, scene, view, markers } = props;
  const { marquee } = drag;
  return (
    <>
      {marquee && (
        <span
          className="marquee"
          style={{
            left: Math.min(marquee.from.x, marquee.to.x),
            top: Math.min(marquee.from.y, marquee.to.y),
            width: Math.abs(marquee.to.x - marquee.from.x),
            height: Math.abs(marquee.to.y - marquee.from.y),
          }}
        />
      )}
      {inspect !== undefined && (
        <span
          className="marker preview-cursor"
          style={{
            transform: `translateX(${String(beatX(inspect, scene.timeline.cycleBeats, view))}px)`,
          }}
          aria-hidden="true"
        />
      )}
      <span
        ref={markers.playhead}
        className="marker playhead"
        aria-hidden="true"
      />
    </>
  );
}

export function TimelineLanes(props: TimelineLanesProps) {
  const { scene, rows, view, width, commands } = props;
  const drag = useLanesDrag(props);
  const [hover, setHover] = useState<Hover>();
  const height = Math.max(1, rows.length) * LANE_ROW;
  const onKeyDown = (event: KeyboardEvent) => {
    if (pressed(event, 'timeline.escape')) {
      event.preventDefault();
      if (drag.dragging) drag.cancel();
      else commands.escape();
      return;
    }
    const run = canvasKeys(event, props);
    if (!run) return;
    event.preventDefault();
    run();
  };
  return (
    <div
      ref={props.areaRef}
      className="timeline-lanes"
      role="group"
      tabIndex={0}
      aria-label={text('timeline.canvas')}
      aria-describedby={props.helpId}
      style={{ height }}
      onKeyDown={onKeyDown}
    >
      <CycleBounds
        cycle={scene.timeline.cycleBeats}
        view={view}
        width={width}
      />
      {rows.map((row, index) => (
        <CanvasRow
          key={row.key}
          row={row}
          index={index}
          props={props}
          drag={drag}
          hover={hover}
          onHover={setHover}
        />
      ))}
      <Overlays props={props} drag={drag} />
    </div>
  );
}
