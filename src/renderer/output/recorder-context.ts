import { createContext, useContext, useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { runningTime } from '../../domain/recording';
import type { Recorder, RecordState } from './record-runtime';

const RecorderContext = createContext<Recorder | undefined>(undefined);

export const RecorderProvider = RecorderContext.Provider;

export function useRecorder(): Recorder | undefined {
  return useContext(RecorderContext);
}

export function useShowInMap(
  recorder: Recorder | undefined,
  show: () => void,
): void {
  useEffect(
    () =>
      recorder?.subscribe((now, before) => {
        if (now.shown !== before.shown) show();
      }),
    [recorder, show],
  );
}

const NOTHING_RECORDED = createStore<RecordState>(() => ({
  active: undefined,
  note: undefined,
  shown: undefined,
}));

export function useRecordState(): RecordState {
  return useStore(useRecorder() ?? NOTHING_RECORDED);
}

const TICK_MS = 1000;

export function useRecordTime(
  startedAt: number | undefined,
  now: () => number = () => performance.now(),
): string | undefined {
  const [, setTicks] = useState(0);
  useEffect(() => {
    if (startedAt === undefined) return undefined;
    const timer = setInterval(() => {
      setTicks((ticks) => ticks + 1);
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [startedAt]);
  return startedAt === undefined ? undefined : runningTime(now() - startedAt);
}

export function shownTime(state: RecordState): number | undefined {
  const { active } = state;
  if (active?.phase !== 'recording' && active?.phase !== 'stopping') {
    return undefined;
  }
  return active.startedAt;
}
