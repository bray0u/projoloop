import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { addLayer } from '../../domain/edits';
import { createNewProject } from '../../domain/new-project';
import type { LayerId, SourceId } from '../../domain/project';
import {
  createProjectStore,
  type ProjectStore,
} from '../../domain/project-store';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import { projectShaders } from './project-shaders';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function projectWith(shaders: number[]): { store: ProjectStore } {
  const store = createProjectStore(createNewProject(sequentialIds()));
  for (const n of shaders) {
    store.commit(
      addLayer(
        store.getState().project.scenes[0]!.id,
        id(810 + n) as LayerId,
        newGeneratedSource('generated.shader', id(710 + n) as SourceId),
      ),
    );
  }
  return { store };
}

describe('the open project’s shaders, for the shader guard', () => {
  it('lists no project while none is open, then every Custom shader source of the open one', () => {
    const app = createStore<{ project: { store: ProjectStore } | undefined }>(
      () => ({ project: undefined }),
    );
    const shaders = projectShaders(app);
    expect(shaders.current()).toBeUndefined();
    const open = projectWith([1, 2]);
    app.setState({ project: open });
    expect(shaders.current()).toEqual([id(711), id(712)]);
    open.store.commit(
      addLayer(
        open.store.getState().project.scenes[0]!.id,
        id(813) as LayerId,
        newGeneratedSource('generated.gradient', id(713) as SourceId),
      ),
    );
    expect(shaders.current()).toEqual([id(711), id(712)]);
  });

  it('tells each project opened, not an edit or a close', () => {
    const first = projectWith([1]);
    const app = createStore<{ project: { store: ProjectStore } | undefined }>(
      () => ({ project: undefined }),
    );
    const opened: (string[] | undefined)[] = [];
    const shaders = projectShaders(app);
    shaders.onOpen(() => opened.push(shaders.current()?.slice()));
    app.setState({ project: first });
    app.setState({ project: first });
    app.setState({ project: undefined });
    app.setState({ project: projectWith([2]) });
    expect(opened).toEqual([[id(711)], [id(712)]]);
  });
});
