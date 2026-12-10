import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ProjectStore } from '../../domain/project-store';
import { beatPosition, timeOfBeat, type Clock } from './beat-clock';
import {
  createBeatClock,
  type ClockRuntime,
  type ClockStatus,
} from './clock-runtime';

export interface GlobalStatus extends ClockStatus {
  compensation: number;
  taps: number;
}

export interface GlobalClock {
  status: Pick<
    StoreApi<GlobalStatus>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  position(now: number, delay?: number): number;
  tap(now: number): void;
  saved: ClockRuntime;
  dispose(): void;
}

export function compensatedTime(
  time: number,
  compensation: number,
  floor: number,
): number {
  return Math.max(time - compensation, floor);
}

export function heldFloor(
  was: Clock,
  is: Clock,
  at: number,
  floor: number,
): number {
  const shown = beatPosition(was, at);
  if (beatPosition(is, at) >= shown) return floor;
  return Math.max(floor, timeOfBeat(is, shown));
}

export function createGlobalClock(options: {
  store: ProjectStore;
  now?: () => number;
}): GlobalClock {
  const { store, now = () => performance.now() } = options;
  const saved = createBeatClock({ store, now });
  const compensation = () => store.getState().project.beatClock.compensation;
  let taps = 0;
  const shown = (): GlobalStatus => ({
    ...saved.status.getState(),
    compensation: compensation(),
    taps,
  });
  const status = createStore<GlobalStatus>(shown);
  let floor = -Infinity;
  const read = (time: number) => compensatedTime(time, compensation(), floor);
  let timing = saved.timing();

  function hold(time: number) {
    const next = saved.timing();
    if (next === timing) return;
    const at = read(time);
    floor = heldFloor(timing, next, at, floor);
    timing = next;
  }

  const stopShowing = saved.status.subscribe(() => {
    hold(now());
    status.setState(shown());
  });

  const stopSettings = store.subscribe((next, previous) => {
    const is = next.project.beatClock.compensation;
    const was = previous.project.beatClock.compensation;
    if (is === was) return;
    floor = compensatedTime(now(), was, floor);
    status.setState(shown());
  });

  return {
    status,
    position: (time, delay = 0) => saved.position(read(time) - delay),
    saved,
    tap(time) {
      taps += 1;
      saved.tap(time);
      hold(time);
      status.setState(shown());
    },
    dispose() {
      stopShowing();
      stopSettings();
      saved.dispose();
    },
  };
}
