import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ScenePicturesApi } from '../../domain/bridge';
import type { Scene } from '../../domain/project';

export interface ScenePicturesState {
  loaded: boolean;
  urls: Readonly<Record<string, string>>;
  pictured: ReadonlyMap<string, Scene>;
}

export interface ScenePictures extends StoreApi<ScenePicturesState> {
  load(scenes: readonly Scene[]): Promise<void>;
  took(scene: Scene, picture: Blob | undefined): void;
  retake(sceneIds: readonly string[]): void;
  dispose(): void;
}

export interface PictureUrls {
  make(picture: Blob): string;
  free(url: string): void;
}

export const PAGE_URLS: PictureUrls = {
  make: (picture) => URL.createObjectURL(picture),
  free: (url) => {
    URL.revokeObjectURL(url);
  },
};

export const PICTURE_TYPE = 'image/webp';

interface Saved {
  api: ScenePicturesApi;
  projectId: string;
}

async function readSaved(
  { api, projectId }: Saved,
  scenes: readonly Scene[],
): Promise<Record<string, Uint8Array>> {
  try {
    return await api.scenePictures(
      projectId,
      scenes.map((scene) => scene.id),
    );
  } catch {
    return {};
  }
}

async function save(
  { api, projectId }: Saved,
  sceneId: string,
  picture: Blob,
): Promise<void> {
  try {
    const bytes = new Uint8Array(await picture.arrayBuffer());
    await api.saveScenePicture(projectId, sceneId, bytes);
  } catch {}
}

function without(
  pictured: ReadonlyMap<string, Scene>,
  sceneIds: readonly string[],
): Map<string, Scene> {
  const kept = new Map(pictured);
  for (const id of sceneIds) kept.delete(id);
  return kept;
}

export function createScenePictures(options: {
  api: ScenePicturesApi;
  projectId: string;
  urls?: PictureUrls;
}): ScenePictures {
  const { urls = PAGE_URLS } = options;
  const store = createStore<ScenePicturesState>(() => ({
    loaded: false,
    urls: {},
    pictured: new Map(),
  }));
  let disposed = false;

  function show(sceneId: string, picture: Blob): void {
    const before = store.getState().urls[sceneId];
    if (before !== undefined) urls.free(before);
    store.setState((state) => ({
      urls: { ...state.urls, [sceneId]: urls.make(picture) },
    }));
  }

  function mark(scene: Scene): void {
    store.setState((state) => ({
      pictured: new Map(state.pictured).set(scene.id, scene),
    }));
  }

  return Object.assign(store, {
    async load(scenes: readonly Scene[]) {
      const saved = await readSaved(options, scenes);
      if (disposed) return;
      for (const scene of scenes) {
        const bytes = saved[scene.id];
        if (!bytes || store.getState().pictured.has(scene.id)) continue;
        show(scene.id, new Blob([bytes as BlobPart], { type: PICTURE_TYPE }));
        mark(scene);
      }
      store.setState({ loaded: true });
    },
    took(scene: Scene, picture: Blob | undefined) {
      if (disposed) return;
      mark(scene);
      if (!picture) return;
      show(scene.id, picture);
      void save(options, scene.id, picture);
    },
    retake(sceneIds: readonly string[]) {
      store.setState((state) => ({
        pictured: without(state.pictured, sceneIds),
      }));
    },
    dispose() {
      disposed = true;
      for (const url of Object.values(store.getState().urls)) urls.free(url);
      store.setState({ urls: {} });
    },
  });
}
