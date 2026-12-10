import type { StoreApi } from 'zustand/vanilla';
import { shaderLayers } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { ProjectShaders } from '../shader-guard';

interface OpenProjects {
  project: { store: Pick<ProjectStore, 'getState'> } | undefined;
}

export function projectShaders(
  app: Pick<StoreApi<OpenProjects>, 'getState' | 'subscribe'>,
): ProjectShaders {
  return {
    current() {
      const open = app.getState().project;
      return (
        open &&
        shaderLayers(open.store.getState().project).map(
          ({ layer }) => layer.source.id,
        )
      );
    },
    onOpen(listener) {
      app.subscribe((state, before) => {
        if (state.project && state.project !== before.project) listener();
      });
    },
  };
}
