import { useMemo, useSyncExternalStore } from 'react';
import type { DisplayAssignment } from '../../domain/bridge';
import type { ProjectStore } from '../../domain/project-store';
import type { Size } from '../../domain/projection';
import { sceneExtents, type SceneExtents } from '../../domain/scene-extents';
import { useStore } from 'zustand';
import type { ProjectionRuntime } from './projection-runtime';
import type { Fades } from '../../domain/scene-fades';

const NO_ASSIGNMENTS: Readonly<Record<string, DisplayAssignment>> = {};
const ignore = () => () => undefined;

export function useDisplaySizes(
  runtime: ProjectionRuntime | undefined,
): Readonly<Record<string, Size>> {
  const assignments = useSyncExternalStore(
    runtime ? runtime.subscribe : ignore,
    () => (runtime ? runtime.getState().assignments : NO_ASSIGNMENTS),
  );
  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(assignments).map(([id, { width, height }]) => [
          id,
          { width, height },
        ]),
      ),
    [assignments],
  );
}

export function useSceneExtents(
  store: ProjectStore,
  runtime: ProjectionRuntime | undefined,
  picks: ReadonlyMap<string, string | null> | undefined,
  fades?: Fades,
  staged?: ReadonlyMap<string, string | null>,
): SceneExtents {
  const arrangement = useStore(
    store,
    (state) => state.project.projectionArrangement,
  );
  const displays = useDisplaySizes(runtime);
  const key = JSON.stringify(
    sceneExtents(arrangement, displays, picks, fades, staged),
  );
  return useMemo(() => JSON.parse(key) as SceneExtents, [key]);
}
