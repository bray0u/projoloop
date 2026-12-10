import { useState, type PointerEvent } from 'react';
import { useStore } from 'zustand';
import {
  copyClips,
  placeClips,
  setClipSides,
} from '../../domain/arrangement-edits';
import type { Clip, ClipId } from '../../domain/arrangements';
import {
  plannedMove,
  plannedResize,
  type Placement,
} from '../../domain/clip-group';
import {
  drawnSides,
  plannedSides,
  type SidePlan,
} from '../../domain/clip-sides';
import type { Side } from '../../domain/transitions';
import { finestStep, sideStep, snapStep, snapTime } from './arrange-geometry';
import { clickedRange } from './arrange-session';
import type { TrackProps } from './ArrangeTracks';
import { rowAt, toggled, type Row } from './track-rows';
import { heldFor } from '../ui/binds';

export type Edge = 'start' | 'end';

const STILL = 3;

interface Held {
  pointer: number;
  x: number;
  clip: Clip;
  edge: Edge | undefined;
  side: Side | undefined;
  zone: Side | undefined;
  reach: number;
  ids: ReadonlySet<string>;
  row: number;
  toggle: boolean;
  extend: boolean;
  moved: boolean;
  copy: boolean;
  free: boolean;
  time: number;
  tracks: number;
}

export type DragPreview =
  | { kind: 'resize'; clips: Placement[] }
  | {
      kind: 'side';
      side: Side;
      length: number;
      changed: boolean;
      clips: SidePlan[];
    }
  | { kind: 'move'; copy: boolean; ok: boolean; clips: Placement[] };

const markedOf = (
  target: EventTarget,
  name: 'edge' | 'side' | 'zone',
): Side | undefined => {
  const part =
    target instanceof Element
      ? target.closest<HTMLElement>(`[data-${name}]`)
      : null;
  const value = part?.dataset[name];
  return value === 'start' || value === 'end' ? value : undefined;
};

const edgeOf = (target: EventTarget): Edge | undefined =>
  markedOf(target, 'edge');

const sideOf = (target: EventTarget): Side | undefined =>
  markedOf(target, 'side');

const zoneOf = (target: EventTarget): Side | undefined =>
  markedOf(target, 'zone');

function shiftOf(held: Held, x: number, pps: number, step: number) {
  const from =
    held.edge === 'end' ? held.clip.start + held.clip.length : held.clip.start;
  return snapTime(from + (x - held.x) / pps, step, held.free) - from;
}

type Planned = Pick<TrackProps, 'arrangement' | 'project' | 'view'>;

function sidePreview(
  held: Held,
  side: Side,
  props: Planned,
  shortest: number,
): DragPreview | undefined {
  const { arrangement, project, view } = props;
  const show = project.transitions;
  const from = drawnSides(arrangement, held.clip, show)[side];
  if (!from) return undefined;
  const inward = side === 'start' ? held.reach : -held.reach;
  const clips = plannedSides(
    arrangement,
    held.ids,
    side,
    from.length + inward / view.pps,
    sideStep(arrangement.unit, shortest),
    show,
  );
  const length =
    clips.find((plan) => plan.id === held.clip.id)?.length ?? from.length;
  return {
    kind: 'side',
    side,
    length,
    changed: length !== from.length,
    clips,
  };
}

export function previewOf(
  held: Held | undefined,
  props: Planned,
  tracks: readonly string[],
  shortest: number,
): DragPreview | undefined {
  if (!held?.moved) return undefined;
  const { arrangement } = props;
  if (held.zone) return sidePreview(held, held.zone, props, shortest);
  if (held.edge) {
    return {
      kind: 'resize',
      clips: plannedResize(
        arrangement,
        held.ids,
        held.edge,
        held.time,
        shortest,
      ),
    };
  }
  const shift = { time: held.time, tracks: held.tracks };
  const plan = plannedMove(arrangement, held.ids, shift, tracks, held.copy);
  return { kind: 'move', copy: held.copy, ...plan };
}

function commitDrag(props: TrackProps, preview: DragPreview) {
  const { store, session, arrangement } = props;
  if (preview.kind === 'side') {
    if (preview.changed) {
      store.commit(setClipSides(arrangement.id, preview.clips));
    }
    return;
  }
  if (preview.kind === 'resize') {
    store.commit(placeClips(arrangement.id, preview.clips, 'clip.length'));
    return;
  }
  if (!preview.ok) return;
  if (!preview.copy) {
    store.commit(placeClips(arrangement.id, preview.clips));
    return;
  }
  const ids = preview.clips.map(() => crypto.randomUUID() as ClipId);
  const done = store.commit(copyClips(arrangement.id, preview.clips, ids));
  if (done.ok) session.setState({ clips: ids });
}

function clicked(props: TrackProps, held: Held) {
  const { session, arrangement } = props;
  const before = session.getState();
  const { id } = held.clip;
  if (held.extend) {
    session.setState(clickedRange(arrangement.clips, before, held.clip));
    return;
  }
  session.setState({
    clips: held.toggle ? toggled(before.clips, id) : [id],
    anchor: id,
  });
}

function sideClicked(props: TrackProps, held: Held, side: Side) {
  const { session } = props;
  const open = session.getState().side;
  const same = open?.clip === held.clip.id && open.side === side;
  session.setState({
    side: same ? undefined : { clip: held.clip.id, side },
  });
}

function pressedParts(target: EventTarget, editable: boolean, kept: boolean) {
  const part = editable && !kept;
  return {
    edge: editable ? edgeOf(target) : undefined,
    side: part ? sideOf(target) : undefined,
    zone: part ? zoneOf(target) : undefined,
  };
}

function pressed(
  event: PointerEvent<HTMLElement>,
  clip: Clip,
  props: TrackProps,
  row: number,
): Held | undefined {
  if (event.button !== 0) return undefined;
  const { session } = props;
  const selected = session.getState().clips;
  const toggle = heldFor(event, 'tracks.clip.toggle');
  const extend = heldFor(event, 'tracks.clip.range') && !toggle;
  const kept = toggle || extend;
  const inGroup = selected.includes(clip.id);
  if (!kept && !inGroup) {
    session.setState({ clips: [clip.id], anchor: clip.id });
  }
  const ids = new Set(inGroup ? selected : [clip.id]);
  if (props.editable) event.currentTarget.setPointerCapture(event.pointerId);
  return {
    pointer: event.pointerId,
    x: event.clientX,
    clip,
    ...pressedParts(event.target, props.editable, kept),
    reach: 0,
    ids,
    row,
    toggle,
    extend,
    moved: false,
    copy: false,
    free: heldFor(event, 'tracks.drag.free'),
    time: 0,
    tracks: 0,
  };
}

function movedHeld(
  held: Held,
  event: PointerEvent<HTMLElement>,
  pps: number,
  step: number,
  row: number | undefined,
): Held {
  const far = Math.abs(event.clientX - held.x) >= STILL;
  const sized = held.edge ?? held.zone;
  const next = {
    ...held,
    free: heldFor(event, 'tracks.drag.free'),
    copy: heldFor(event, 'tracks.drag.copy') && !sized,
  };
  const stays = sized !== undefined || heldFor(event, 'tracks.drag.lock');
  const tracks = stays ? 0 : row === undefined ? held.tracks : row - held.row;
  return {
    ...next,
    reach: event.clientX - held.x,
    moved: held.moved || far || tracks !== 0,
    time: shiftOf(next, event.clientX, pps, step),
    tracks,
  };
}

function useSteps(props: TrackProps) {
  const { arrangement, session } = props;
  const snaps = useStore(session, (state) => state.snaps);
  const step = snapStep(arrangement.unit, snaps[arrangement.unit]);
  return { step, finest: finestStep(arrangement.unit) };
}

interface Layout {
  tracks: readonly string[];
  rows: () => readonly Row[];
  y: (clientY: number) => number;
}

function followed(
  held: Held,
  event: PointerEvent<HTMLElement>,
  props: TrackProps,
  layout: Layout,
  step: number,
): Held {
  if (!props.editable) return held;
  const row = rowAt(layout.rows(), layout.y(event.clientY));
  return movedHeld(held, event, props.view.pps, step, row);
}

function released(
  props: TrackProps,
  held: Held,
  plan: DragPreview | undefined,
): void {
  if (plan) commitDrag(props, plan);
  else if (held.side && !held.edge) sideClicked(props, held, held.side);
  else clicked(props, held);
}

export function useClipDrag(
  props: TrackProps,
  layout: Layout,
  keepKeys: () => void,
) {
  const [held, setHeld] = useState<Held>();
  const { step, finest } = useSteps(props);
  const shortest = held?.free ? finest : step;
  const mine = (event: PointerEvent<HTMLElement>) =>
    held?.pointer === event.pointerId ? held : undefined;
  return {
    held,
    preview: previewOf(held, props, layout.tracks, shortest),
    down: (event: PointerEvent<HTMLElement>, clip: Clip) => {
      const row = Math.max(0, layout.tracks.indexOf(clip.surface));
      setHeld(pressed(event, clip, props, row));
    },
    move: (event: PointerEvent<HTMLElement>) => {
      const now = mine(event);
      if (now) setHeld(followed(now, event, props, layout, step));
    },
    up: (event: PointerEvent<HTMLElement>) => {
      const now = mine(event);
      if (!now) return;
      setHeld(undefined);
      const done = followed(now, event, props, layout, step);
      released(props, now, previewOf(done, props, layout.tracks, shortest));
      keepKeys();
    },
    cancel: (): boolean => {
      setHeld(undefined);
      return held !== undefined;
    },
  };
}

export type ClipDrag = ReturnType<typeof useClipDrag>;
