import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { nearestShown, scrollSpeed, type ScreenPlace } from './row-drag-near';
import type { AppKeyId } from '../../domain/app-keys';
import { heldFor, pressedIn } from './binds';

export type MoveKeys = Extract<AppKeyId, 'layers.move' | 'inspector.move'>;
export type CopyDrag = Extract<AppKeyId, `${string}.drag.copy`>;

const copyHeld = (copies: CopyDrag | undefined, event: Pointer) =>
  copies !== undefined && heldFor(event, copies);

function inLowerHalf(event: DragEvent): boolean {
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientY > box.top + box.height / 2;
}

function carryRow(event: DragEvent): void {
  const line = event.currentTarget.closest('li');
  if (line) event.dataTransfer.setDragImage(line, 0, 0);
  event.dataTransfer.effectAllowed = 'copyMove';
}

export type DropSide = 'before' | 'after';

function marks(
  over: { id: string; side: DropSide } | undefined,
  id: string,
  dragged: boolean,
): string | undefined {
  const names = [
    over?.id === id ? `drop-${over.side}` : undefined,
    dragged ? 'dragging' : undefined,
  ].filter((name) => name !== undefined);
  return names.length > 0 ? names.join(' ') : undefined;
}

function takes<Drop>(landing: Drop | null | undefined): landing is Drop {
  return landing !== null && landing !== undefined;
}

function scrollerOf(element: Element): HTMLElement | undefined {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (at === document.body) return undefined;
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  return undefined;
}

interface Pointer {
  clientX: number;
  clientY: number;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const leftWindow = (event: globalThis.DragEvent) =>
  event.clientX <= 0 ||
  event.clientY <= 0 ||
  event.clientX >= window.innerWidth ||
  event.clientY >= window.innerHeight;

function useWindowDrop(
  dragging: boolean,
  handlers: {
    copy: (event: globalThis.DragEvent) => boolean;
    dropLast: () => void;
    markNearest: (pointer: Pointer) => void;
    scroller: () => HTMLElement | undefined;
  },
) {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    if (!dragging) return undefined;
    let pointer: Pointer | undefined;
    const follow = (event: globalThis.DragEvent) => {
      pointer = event;
    };
    const leave = (event: globalThis.DragEvent) => {
      if (leftWindow(event)) pointer = undefined;
    };
    const over = (event: globalThis.DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = latest.current.copy(event)
          ? 'copy'
          : 'move';
      }
      latest.current.markNearest(event);
    };
    const drop = (event: globalThis.DragEvent) => {
      event.preventDefault();
      latest.current.dropLast();
    };
    let frame = 0;
    let then = performance.now();
    let carried = 0;
    const scroll = (now: number) => {
      const seconds = (now - then) / 1000;
      then = now;
      const box = latest.current.scroller();
      const speed =
        pointer && box
          ? scrollSpeed(pointer.clientY, box.getBoundingClientRect())
          : 0;
      carried = speed === 0 ? 0 : carried + speed * seconds;
      const step = Math.trunc(carried);
      if (box && pointer && step !== 0) {
        carried -= step;
        const before = box.scrollTop;
        box.scrollTop += step;
        if (box.scrollTop !== before) latest.current.markNearest(pointer);
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    window.addEventListener('dragover', follow, true);
    window.addEventListener('dragleave', leave, true);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('dragover', follow, true);
      window.removeEventListener('dragleave', leave, true);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [dragging]);
}

type Lands<Row, Drop, Place> = (
  dragged: Row,
  place: Place,
  below: boolean,
  copy: boolean,
) => Drop | null | undefined;

type Places<Place> = Map<string, { place: Place; side: DropSide | undefined }>;

interface Drag<Row, Drop, Place> {
  list: string;
  places: Places<Place>;
  dragged: Row | undefined;
  over: { id: string; side: DropSide } | undefined;
  copies: CopyDrag | undefined;
  lands: Lands<Row, Drop, Place>;
  mark: (place: Place, below: boolean, landing: Drop | null) => void;
  drop: (drop: Drop, dragged: Row) => void;
}

function placeBoxes<Row, Drop, Place extends { id: string }>(
  drag: Drag<Row, Drop, Place>,
  row: Row,
  copy: boolean,
): ScreenPlace[] {
  const boxes = new Map<HTMLElement, DOMRect>();
  const boxOf = (scroller: HTMLElement) => {
    const box = boxes.get(scroller) ?? scroller.getBoundingClientRect();
    boxes.set(scroller, box);
    return box;
  };
  const selector = `[data-drop-list="${CSS.escape(drag.list)}"]`;
  return [...document.querySelectorAll<HTMLElement>(selector)].flatMap(
    (element) => {
      const key = element.dataset['dropPlace'] ?? '';
      const entry = drag.places.get(key);
      if (!entry) return [];
      const taken = [false, true].some(
        (below) => drag.lands(row, entry.place, below, copy) !== undefined,
      );
      const box = element.getBoundingClientRect();
      if (!taken || box.height === 0) return [];
      const scroller = scrollerOf(element);
      return [
        {
          id: key,
          top: box.top,
          bottom: box.bottom,
          side: entry.side,
          box: scroller && boxOf(scroller),
        },
      ];
    },
  );
}

function markNearest<Row, Drop, Place extends { id: string }>(
  drag: Drag<Row, Drop, Place>,
  pointer: Pointer,
): void {
  const { dragged } = drag;
  if (!dragged) return;
  const copy = copyHeld(drag.copies, pointer);
  const near = nearestShown(placeBoxes(drag, dragged, copy), pointer.clientY);
  const entry = near && drag.places.get(near.id);
  if (!near || !entry) return;
  const landing = drag.lands(dragged, entry.place, near.below, copy);
  if (landing !== undefined) drag.mark(entry.place, near.below, landing);
}

function dropEvents<Row, Drop, Place>(
  drag: Drag<Row, Drop, Place>,
  place: Place,
  landing: (event: DragEvent) => Drop | null | undefined,
  below: (event: DragEvent) => boolean,
) {
  return {
    onDragOver: (event: DragEvent) => {
      const found = landing(event);
      if (found === undefined) return;
      event.stopPropagation();
      if (found !== null) {
        event.preventDefault();
        event.dataTransfer.dropEffect = copyHeld(drag.copies, event)
          ? 'copy'
          : 'move';
      }
      drag.mark(place, below(event), found);
    },
    onDrop: (event: DragEvent) => {
      const found = landing(event);
      if (!takes(found) || !drag.dragged) return;
      event.preventDefault();
      event.stopPropagation();
      drag.drop(found, drag.dragged);
    },
  };
}

function dropTarget<
  Row extends { id: string },
  Drop,
  Place extends { id: string },
>(
  drag: Drag<Row, Drop, Place>,
  key: string,
  place: Place,
  side: DropSide | undefined,
) {
  drag.places.set(key, { place, side });
  const { dragged } = drag;
  const below = (event: DragEvent) =>
    side === undefined ? inLowerHalf(event) : side === 'after';
  const landing = (event: DragEvent) =>
    dragged
      ? drag.lands(dragged, place, below(event), copyHeld(drag.copies, event))
      : undefined;
  return {
    'data-drop-list': drag.list,
    'data-drop-place': key,
    className: marks(drag.over, place.id, dragged?.id === place.id),
    ...dropEvents(drag, place, landing, below),
  };
}

export function useRowDrag<
  Row extends { id: string },
  Drop,
  Place extends { id: string } = Row,
>(
  lands: Lands<Row, Drop, Place>,
  commit: (drop: Drop, dragged: Row) => void,
  copies?: CopyDrag,
) {
  const [dragged, setDragged] = useState<Row>();
  const [over, setOver] = useState<{ id: string; side: DropSide }>();
  const last = useRef<{ drop: Drop } | undefined>(undefined);
  const list = useId();
  const places = useRef<Places<Place>>(new Map());
  const scroller = useRef<HTMLElement | undefined>(undefined);
  const end = () => {
    setDragged(undefined);
    setOver(undefined);
    last.current = undefined;
    scroller.current = undefined;
  };
  const drag: Drag<Row, Drop, Place> = {
    list,
    places: places.current,
    dragged,
    over,
    copies,
    lands,
    mark: (place, below, landing) => {
      if (landing === null) {
        setOver(undefined);
        last.current = undefined;
        return;
      }
      setOver({ id: place.id, side: below ? 'after' : 'before' });
      last.current = { drop: landing };
    },
    drop: (drop, row) => {
      end();
      commit(drop, row);
    },
  };
  useWindowDrop(dragged !== undefined, {
    copy: (event) => copyHeld(copies, event),
    dropLast: () => {
      const landing = last.current;
      if (landing && dragged) commit(landing.drop, dragged);
      end();
    },
    markNearest: (pointer) => {
      markNearest(drag, pointer);
    },
    scroller: () => scroller.current,
  });
  const target = (place: Place, side?: DropSide) =>
    dropTarget(drag, place.id, place, side);
  return {
    dragged,
    grip: (row: Row) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        carryRow(event);
        scroller.current = scrollerOf(event.currentTarget);
        setDragged(row);
      },
      onDragEnd: end,
    }),
    target,
    alsoOn: (place: Place, side: DropSide) => ({
      ...dropTarget(drag, `also/${side}/${place.id}`, place, side),
      className: undefined,
    }),
  };
}

export function dropPlace(from: number, at: number, below: boolean): number {
  const to = at + (below ? 1 : 0);
  return from < to ? to - 1 : to;
}

export function movedChord(
  event: Parameters<typeof pressedIn>[0],
  keys: MoveKeys,
): number | undefined {
  return pressedIn(event, [keys])?.chord;
}

export function keyPlace(
  event: Parameters<typeof pressedIn>[0],
  keys: MoveKeys,
  index: number,
  last: number,
): number | undefined {
  const chord = movedChord(event, keys);
  return chord === undefined
    ? undefined
    : [index - 1, index + 1, 0, last][chord];
}

export type RowGrip = ReturnType<ReturnType<typeof useRowDrag>['grip']>;
