import { useState } from 'react';
import { useStore } from 'zustand';
import { snapStep, snapTime, xTime } from './arrange-geometry';
import { dropScene } from './arrange-drop';
import type { TrackProps } from './ArrangeTracks';
import { heldFor } from '../ui/binds';

type DragEvent = React.DragEvent<HTMLElement>;

const localX = (event: { clientX: number }, element: Element) =>
  event.clientX - element.getBoundingClientRect().left;

export interface Landing {
  surfaces: readonly string[];
  start: number;
}

export function useSceneDrop(props: TrackProps, tracks: readonly string[]) {
  const { arrangement, store, session, view } = props;
  const [landing, setLanding] = useState<Landing>();
  const snaps = useStore(session, (state) => state.snaps);
  const step = snapStep(arrangement.unit, snaps[arrangement.unit]);
  const dragged = () =>
    props.editable ? session.getState().dragging : undefined;
  const at = (event: DragEvent, surface: string): Landing => {
    const picked = session.getState().surfaces;
    const surfaces = picked.includes(surface)
      ? tracks.filter((track) => picked.includes(track))
      : [surface];
    const time = xTime(localX(event, event.currentTarget), view);
    const free = heldFor(event, 'tracks.drop.free');
    return { surfaces, start: snapTime(time, step, free) };
  };
  return {
    landing,
    over: (event: DragEvent, surface: string) => {
      if (dragged() === undefined) return;
      event.preventDefault();
      setLanding(at(event, surface));
    },
    leave: () => {
      setLanding(undefined);
    },
    drop: (event: DragEvent, surface: string) => {
      const scene = dragged();
      setLanding(undefined);
      if (scene === undefined) return;
      event.preventDefault();
      dropScene(store, arrangement.id, { scene, ...at(event, surface) });
    },
  };
}

export type SceneDrop = ReturnType<typeof useSceneDrop>;
