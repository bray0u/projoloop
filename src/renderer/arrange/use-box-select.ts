import { useState, type PointerEvent } from 'react';
import type { Arrangement } from '../../domain/arrangements';
import { clipsInBox } from '../../domain/clip-group';
import { xTime, type TimeView } from './arrange-geometry';
import type { ArrangeSession, ArrangeSessionStore } from './arrange-session';
import { rowsCrossed, type Row } from './track-rows';
import { heldFor } from '../ui/binds';

const STILL = 3;

export interface Boxing {
  pointer: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  add: boolean;
  base: Pick<ArrangeSession, 'clips' | 'anchor'>;
}

const onPart = (target: EventTarget) =>
  target instanceof Element && target.closest('.clip, .track-name') !== null;

function boxed(
  box: Boxing,
  arrangement: Pick<Arrangement, 'clips'>,
  rows: readonly Row[],
  time: (x: number) => number,
): readonly string[] {
  const touched = clipsInBox(arrangement, {
    from: time(box.x0),
    to: time(box.x1),
    surfaces: rowsCrossed(rows, box.y0, box.y1),
  });
  return box.add ? [...new Set([...box.base.clips, ...touched])] : touched;
}

const isFar = (box: Boxing) =>
  Math.abs(box.x1 - box.x0) >= STILL || Math.abs(box.y1 - box.y0) >= STILL;

interface BoxParts {
  arrangement: Pick<Arrangement, 'clips'>;
  session: ArrangeSessionStore;
  view: TimeView;
  names: number;
  rows: () => readonly Row[];
  at: (event: { clientX: number; clientY: number }) => [number, number];
}

const heldBy = (box: Boxing | undefined, event: { pointerId: number }) =>
  box?.pointer === event.pointerId ? box : undefined;

const drawn = (box: Boxing | undefined) =>
  box && isFar(box) ? box : undefined;

function started(
  event: PointerEvent<HTMLElement>,
  parts: BoxParts,
): Boxing | undefined {
  if (event.button !== 0 || onPart(event.target)) return undefined;
  event.currentTarget.setPointerCapture(event.pointerId);
  const [x, y] = parts.at(event);
  const { clips, anchor } = parts.session.getState();
  return {
    pointer: event.pointerId,
    x0: x,
    y0: y,
    x1: x,
    y1: y,
    add: heldFor(event, 'tracks.box.add'),
    base: { clips, anchor },
  };
}

function stretched(
  box: Boxing,
  event: PointerEvent<HTMLElement>,
  parts: BoxParts,
): Boxing {
  const [x1, y1] = parts.at(event);
  const next = { ...box, x1, y1 };
  if (isFar(next)) {
    const time = (x: number) => xTime(x - parts.names, parts.view);
    parts.session.setState({
      clips: boxed(next, parts.arrangement, parts.rows(), time),
      anchor: undefined,
    });
  }
  return next;
}

export function useBoxSelect(parts: BoxParts) {
  const [box, setBox] = useState<Boxing>();
  const mine = (event: PointerEvent<HTMLElement>) => heldBy(box, event);
  return {
    box: drawn(box),
    down: (event: PointerEvent<HTMLElement>) => {
      const next = started(event, parts);
      if (next) setBox(next);
    },
    move: (event: PointerEvent<HTMLElement>) => {
      const now = mine(event);
      if (now) setBox(stretched(now, event, parts));
    },
    up: (event: PointerEvent<HTMLElement>) => {
      const now = mine(event);
      if (!now) return;
      setBox(undefined);
      if (!isFar(now) && !now.add) parts.session.setState({ clips: [] });
    },
    cancel: (): boolean => {
      if (!box) return false;
      setBox(undefined);
      parts.session.setState(box.base);
      return true;
    },
  };
}
