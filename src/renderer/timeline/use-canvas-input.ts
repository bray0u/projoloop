import { useCallback, useEffect, useRef, useState } from 'react';
import type { View } from './timeline-geometry';
import { heldFor, holdsSpace } from '../ui/binds';

export function useWidth() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  const ref = useCallback((next: HTMLElement | null) => {
    setElement(next as HTMLDivElement | null);
  }, []);
  return { ref, width, element };
}

interface PanState {
  element: HTMLElement;
  latest: {
    current: {
      view: View;
      onView: (view: View) => void;
      onZoom: (factor: number, x: number) => void;
    };
  };
  space: boolean;
  pan: { pointerId: number; x: number; scroll: number } | undefined;
}

function panWheel(state: PanState, event: WheelEvent): void {
  const { view, onView, onZoom } = state.latest.current;
  if (heldFor(event, 'timeline.wheel.zoom')) {
    event.preventDefault();
    const x = event.clientX - state.element.getBoundingClientRect().left;
    onZoom(event.deltaY < 0 ? 1.2 : 1 / 1.2, x);
    return;
  }
  const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  const scroll = heldFor(event, 'timeline.wheel.scroll');
  if (!scroll && !sideways) return;
  event.preventDefault();
  const delta = scroll ? event.deltaY : event.deltaX;
  onView({ ...view, scroll: view.scroll + delta });
}

function panDown(state: PanState, event: PointerEvent): void {
  const panning =
    event.button === 1 ||
    (event.button === 0 && heldFor(event, 'timeline.pan', state.space));
  if (!panning) return;
  event.preventDefault();
  event.stopPropagation();
  state.pan = {
    pointerId: event.pointerId,
    x: event.clientX,
    scroll: state.latest.current.view.scroll,
  };
  state.element.setPointerCapture(event.pointerId);
}

function panMove(state: PanState, event: PointerEvent): void {
  const { pan } = state;
  if (pan?.pointerId !== event.pointerId) return;
  const { view, onView } = state.latest.current;
  onView({ ...view, scroll: pan.scroll - (event.clientX - pan.x) });
}

function panUp(state: PanState, event: PointerEvent): void {
  if (state.pan?.pointerId === event.pointerId) state.pan = undefined;
}

function attachPan(state: PanState): () => void {
  const { element } = state;
  const listeners: [string, EventListener, AddEventListenerOptions][] = [
    [
      'wheel',
      (event: Event) => {
        panWheel(state, event as WheelEvent);
      },
      { passive: false },
    ],
    [
      'keydown',
      (event: Event) => {
        if (holdsSpace(event as KeyboardEvent)) state.space = true;
      },
      {},
    ],
    [
      'keyup',
      (event: Event) => {
        if (holdsSpace(event as KeyboardEvent)) state.space = false;
      },
      {},
    ],
    [
      'pointerdown',
      (event: Event) => {
        panDown(state, event as PointerEvent);
      },
      { capture: true },
    ],
    [
      'pointermove',
      (event: Event) => {
        panMove(state, event as PointerEvent);
      },
      {},
    ],
    [
      'pointerup',
      (event: Event) => {
        panUp(state, event as PointerEvent);
      },
      {},
    ],
  ];
  for (const [type, listener, options] of listeners) {
    element.addEventListener(type, listener, options);
  }
  return () => {
    for (const [type, listener, options] of listeners) {
      element.removeEventListener(type, listener, {
        capture: options.capture ?? false,
      });
    }
  };
}

export function usePan(
  element: HTMLElement | null,
  view: View,
  onView: (view: View) => void,
  onZoom: (factor: number, x: number) => void,
): void {
  const latest = useRef({ view, onView, onZoom });
  latest.current = { view, onView, onZoom };
  useEffect(
    () =>
      element
        ? attachPan({ element, latest, space: false, pan: undefined })
        : undefined,
    [element],
  );
}
