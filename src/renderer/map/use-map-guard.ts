import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ProjectStore } from '../../domain/project-store';
import type { ProjectionRuntime } from '../output/projection-runtime';
import type { RunRuntime, RunState } from '../run/run-runtime';
import { createLiveSessions, type LiveSessions } from './live-sessions';
import type { MapGuard } from './map-guard';

const NOTHING: readonly string[] = [];
const ignore = () => () => undefined;

export function useRunState<Value>(
  run: RunRuntime | undefined,
  pick: (state: RunState) => Value,
  fallback: Value,
): Value {
  return useSyncExternalStore(run ? run.subscribe : ignore, () =>
    run ? pick(run.getState()) : fallback,
  );
}

function useLiveSessions(
  store: ProjectStore,
  live: readonly string[],
): LiveSessions | undefined {
  const [sessions, setSessions] = useState<LiveSessions>();
  useEffect(() => {
    const made = createLiveSessions({ store });
    setSessions(made);
    return () => {
      made.dispose();
    };
  }, [store]);
  useEffect(() => {
    sessions?.authorize(live);
  }, [sessions, live]);
  return sessions;
}

function useLiveEditEnds(
  run: RunRuntime | undefined,
  projection: ProjectionRuntime | undefined,
  inMap: boolean,
): void {
  useEffect(() => {
    if (inMap || !run) return;
    for (const id of run.getState().liveEdit) run.setLiveEdit(id, false);
  }, [inMap, run]);
  useEffect(() => {
    if (!run || !projection) return undefined;
    return projection.subscribe((next) => {
      for (const id of run.getState().liveEdit) {
        if (next.activity[id] !== 'active') run.setLiveEdit(id, false);
      }
    });
  }, [run, projection]);
}

export function useMapGuardValue(options: {
  store: ProjectStore;
  run: RunRuntime | undefined;
  projection: ProjectionRuntime | undefined;
  inMap: boolean;
}): MapGuard {
  const { store, run, projection, inMap } = options;
  const onAir = useRunState(run, (state) => state.onAir, false);
  const live = useRunState(run, (state) => state.liveEdit, NOTHING);
  const sessions = useLiveSessions(store, live);
  useLiveEditEnds(run, projection, inMap);
  return useMemo(
    () => ({
      onAir,
      live,
      sessions,
      enable: (id: string) => run?.setLiveEdit(id, true),
      lock: (id: string) => run?.setLiveEdit(id, false),
    }),
    [onAir, live, sessions, run],
  );
}
