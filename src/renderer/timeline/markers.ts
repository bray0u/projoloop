import { useEffect, useMemo, useRef } from 'react';
import { wrapBeat } from '../../domain/timeline';
import type { GlobalClock } from '../audio/global-clock';
import { beatX, type View } from './timeline-geometry';

export type Moving = Set<HTMLElement>;

function moveTo(elements: Moving, x: number): void {
  for (const element of elements) {
    element.style.transform = `translateX(${x.toFixed(1)}px)`;
  }
}

export function drawMarkers(
  markers: { playheads: Moving },
  global: number,
  place: { cycle: number; view: View },
): void {
  const { cycle, view } = place;
  moveTo(markers.playheads, beatX(wrapBeat(global, cycle), cycle, view));
}

export function keepMarker(set: Moving, element: HTMLElement | null): void {
  if (element) {
    set.add(element);
    return;
  }
  for (const known of set) {
    if (!known.isConnected) set.delete(known);
  }
}

export function useMarkers(
  clock: Pick<GlobalClock, 'position'> | undefined,
  cycle: number,
  view: View,
) {
  const sets = useRef({
    playheads: new Set<HTMLElement>(),
  });
  useEffect(() => {
    if (!clock) return undefined;
    let frame = requestAnimationFrame(function draw(time) {
      drawMarkers(sets.current, clock.position(time), { cycle, view });
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [clock, cycle, view]);
  return useMemo(
    () => ({
      playhead: (element: HTMLElement | null) => {
        keepMarker(sets.current.playheads, element);
      },
    }),
    [],
  );
}

export type MarkerRefs = ReturnType<typeof useMarkers>;
