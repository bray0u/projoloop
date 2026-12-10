import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Scene } from '../../domain/project';
import { text } from '../../domain/strings';
import type {
  ControlPoint,
  Lane,
  PointId,
  TargetKind,
} from '../../domain/timeline';
import type { TimelineCommands } from './TimelineLanes';
import {
  dragChanges,
  dragCopies,
  draggedLanes,
  dragStep,
  type PointDrag,
} from './point-drag';
import type { Snap, View } from './timeline-geometry';
import type { LaneRow } from './timeline-rows';
import {
  clickedPoint,
  joined,
  LANE_ROW,
  marqueeSelection,
  type CanvasPx,
  type TimelineSelection,
} from './timeline-selection';
import { heldFor } from '../ui/binds';

type Drag =
  | {
      kind: 'points';
      pointerId: number;
      startX: number;
      startY: number;
      row: { top: number; height: number };
      span: { left: number; right: number };
      target: TargetKind;
      moved: boolean;
      still: TimelineSelection | undefined;
      points: PointDrag;
    }
  | {
      kind: 'marquee';
      pointerId: number;
      from: CanvasPx;
      to: CanvasPx;
      base: TimelineSelection | undefined;
    };

interface PointerLike {
  pointerId: number;
  clientX: number;
  clientY: number;
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export const local = (
  event: { clientX: number; clientY: number },
  element: Element,
): CanvasPx => {
  const box = element.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
};

export interface LanesDragContext {
  scene: Scene;
  rows: readonly LaneRow[];
  view: View;
  width: number;
  snap: Snap;
  selection: TimelineSelection;
  onSelect: (selection: TimelineSelection) => void;
  commands: TimelineCommands;
  announce: (message: string) => void;
}

interface Press {
  ids: ReadonlySet<PointId>;
  now: TimelineSelection | undefined;
  still: TimelineSelection | undefined;
}

function pressOn(
  context: LanesDragContext,
  event: PointerEvent,
  lane: Lane,
  point: ControlPoint,
): Press {
  const { selection } = context;
  const toggle = heldFor(event, 'timeline.point.toggle');
  const clicked = clickedPoint(selection, lane, point, {
    toggle,
    extend: heldFor(event, 'timeline.point.range'),
  });
  if (selection.kind === 'points' && selection.ids.has(point.id)) {
    return { ids: selection.ids, now: undefined, still: clicked };
  }
  const alone = new Set([point.id]);
  if (toggle) return { ids: alone, now: undefined, still: clicked };
  return {
    ids: clicked.kind === 'points' ? clicked.ids : alone,
    now: clicked,
    still: undefined,
  };
}

function originOf(scene: Scene, ids: ReadonlySet<string>) {
  return new Map(
    scene.timeline.lanes
      .flatMap((lane) => lane.points)
      .filter((point) => ids.has(point.id))
      .map((point) => [point.id, point.beat] as const),
  );
}

interface Held {
  context: LanesDragContext;
  drag: Drag | undefined;
  setDrag: (drag: Drag | undefined) => void;
  lanes: readonly Lane[];
}

function ownDrag<Kind extends Drag['kind']>(
  held: Held,
  event: Pick<PointerLike, 'pointerId'>,
  kind: Kind,
): Extract<Drag, { kind: Kind }> | undefined {
  const { drag } = held;
  return drag?.kind === kind && drag.pointerId === event.pointerId
    ? (drag as Extract<Drag, { kind: Kind }>)
    : undefined;
}

function cancelDrag(held: Held): void {
  held.setDrag(undefined);
  held.context.announce(text('timeline.announce.canceled'));
}

const areaOf = (element: HTMLElement): Element =>
  element.closest('.timeline-lanes') ?? element;

function rowBox(element: HTMLElement): { top: number; height: number } {
  const box = element.closest('.timeline-row')?.getBoundingClientRect();
  return { top: box?.top ?? 0, height: box?.height || LANE_ROW };
}

function startPointDrag(
  held: Held,
  event: PointerEvent<HTMLElement>,
  pressedOn: { row: LaneRow; point: ControlPoint },
  press: Press,
): void {
  const { kind } = pressedOn.row.target;
  const area = areaOf(event.currentTarget).getBoundingClientRect();
  event.currentTarget.setPointerCapture(event.pointerId);
  held.setDrag({
    kind: 'points',
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    row: rowBox(event.currentTarget),
    span: {
      left: held.context.width > 0 ? area.left : -Infinity,
      right: held.context.width > 0 ? area.left + held.context.width : Infinity,
    },
    target: kind,
    moved: false,
    still: press.still,
    points: {
      origin: originOf(held.context.scene, press.ids),
      primary: pressedOn.point.id,
      beats: 0,
      value: undefined,
      copy: false,
    },
  });
}

function pointDown(
  held: Held,
  event: PointerEvent<HTMLElement>,
  pressedOn: { row: LaneRow; lane: Lane; point: ControlPoint },
): void {
  if (event.button === 2 && heldFor(event, 'timeline.point.remove')) {
    event.preventDefault();
    event.stopPropagation();
    if (held.drag) cancelDrag(held);
    else held.context.commands.removePoint(pressedOn.lane, pressedOn.point);
    return;
  }
  if (event.button !== 0) return;
  event.stopPropagation();
  const press = pressOn(held.context, event, pressedOn.lane, pressedOn.point);
  if (press.now) held.context.onSelect(press.now);
  startPointDrag(held, event, pressedOn, press);
}

function lockOf(
  drag: Extract<Drag, { kind: 'points' }>,
  event: PointerLike,
): 'time' | 'value' | undefined {
  if (!heldFor(event, 'timeline.drag.lock')) return undefined;
  const across = Math.abs(event.clientX - drag.startX);
  return across >= Math.abs(event.clientY - drag.startY) ? 'time' : 'value';
}

function pointMove(held: Held, event: PointerLike): void {
  const drag = ownDrag(held, event, 'points');
  if (!drag) return;
  const moved =
    drag.moved ||
    Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 3;
  if (!moved) return;
  const { view, snap, scene } = held.context;
  const points = dragStep(
    drag.points,
    drag.startX,
    {
      x: Math.min(drag.span.right, Math.max(drag.span.left, event.clientX)),
      y: event.clientY - drag.row.top,
      free: heldFor(event, 'timeline.drag.free'),
      lock: lockOf(drag, event),
      copy: heldFor(event, 'timeline.drag.copy'),
    },
    {
      ppb: view.ppb,
      cycle: scene.timeline.cycleBeats,
      snap,
      height: drag.row.height,
      kind:
        drag.target.type === 'number' ||
        Math.abs(event.clientY - drag.startY) > 3
          ? drag.target
          : undefined,
    },
  );
  held.setDrag({ ...drag, moved, points });
}

function pointUp(held: Held, event: PointerLike): void {
  const drag = ownDrag(held, event, 'points');
  if (!drag) return;
  held.setDrag(undefined);
  const { commands, onSelect } = held.context;
  if (!drag.moved) {
    if (drag.still) onSelect(drag.still);
    return;
  }
  if (drag.points.copy) {
    commands.copyTo(dragCopies(drag.points));
    return;
  }
  const { label, changes } = dragChanges(drag.points);
  commands.change(label, changes);
}

function marqueeDown(held: Held, event: PointerEvent<HTMLElement>): void {
  if (event.button !== 0 || event.target !== event.currentTarget) return;
  const at = local(event, areaOf(event.currentTarget));
  event.currentTarget.setPointerCapture(event.pointerId);
  held.setDrag({
    kind: 'marquee',
    pointerId: event.pointerId,
    from: at,
    to: at,
    base: heldFor(event, 'timeline.box.add')
      ? held.context.selection
      : undefined,
  });
}

function marqueeMove(held: Held, event: PointerEvent<HTMLElement>): void {
  const drag = ownDrag(held, event, 'marquee');
  if (drag)
    held.setDrag({ ...drag, to: local(event, areaOf(event.currentTarget)) });
}

function marqueeUp(held: Held, event: PointerEvent, onClick: () => void): void {
  const drag = ownDrag(held, event, 'marquee');
  if (!drag) return;
  held.setDrag(undefined);
  const { from, to } = drag;
  if (Math.hypot(to.x - from.x, to.y - from.y) <= 3) {
    onClick();
    return;
  }
  const { rows, scene, view } = held.context;
  const boxed = marqueeSelection(
    rows,
    held.lanes,
    scene.timeline.cycleBeats,
    view,
    [drag.from, drag.to],
  );
  held.context.onSelect(drag.base ? joined(drag.base, boxed) : boxed);
}

export function useLanesDrag(context: LanesDragContext) {
  const [drag, setShownDrag] = useState<Drag>();
  const latest = useRef(drag);
  const setDrag = (next: Drag | undefined) => {
    latest.current = next;
    setShownDrag(next);
  };
  const lanes = draggedLanes(
    context.scene.timeline.lanes,
    drag?.kind === 'points' ? drag.points : undefined,
  );
  const held: Held = { context, drag, setDrag, lanes };
  const current = useRef(held);
  current.current = held;
  const pointsDragged = drag?.kind === 'points';
  useEffect(() => {
    if (!pointsDragged) return;
    const now = (): Held => ({ ...current.current, drag: latest.current });
    const move = (event: globalThis.PointerEvent) => {
      pointMove(now(), event);
    };
    const up = (event: globalThis.PointerEvent) => {
      pointUp(now(), event);
    };
    const down = (event: globalThis.PointerEvent) => {
      if (event.button === 2) cancelDrag(now());
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointerdown', down);
    };
  }, [pointsDragged]);
  return {
    lanes,
    dragging: drag !== undefined,
    marquee: drag?.kind === 'marquee' ? drag : undefined,
    cancel: () => {
      cancelDrag(held);
    },
    point: {
      down: (
        event: PointerEvent<HTMLElement>,
        row: LaneRow,
        lane: Lane,
        point: ControlPoint,
      ) => {
        pointDown(held, event, { row, lane, point });
      },
    },
    empty: {
      down: (event: PointerEvent<HTMLElement>) => {
        marqueeDown(held, event);
      },
      move: (event: PointerEvent<HTMLElement>) => {
        marqueeMove(held, event);
      },
      up: (event: PointerEvent, onClick: () => void) => {
        marqueeUp(held, event, onClick);
      },
    },
  };
}

export type LanesDrag = ReturnType<typeof useLanesDrag>;
