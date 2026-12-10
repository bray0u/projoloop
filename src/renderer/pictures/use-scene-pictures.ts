import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ScenePicturesApi } from '../../domain/bridge';
import type { Scene } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { RenderContext } from '../../domain/render-snapshot';
import type { RenderClient } from '../render-client';
import {
  nextPicture,
  type PictureJob,
  type SourceReadiness,
  PICTURE_DELAY_MS,
  PICTURE_WIDTH,
  startedScenes,
  withPictureRender,
} from './picture-due';
import {
  createScenePictures,
  type PictureUrls,
  type ScenePictures,
  type ScenePicturesState,
} from './scene-pictures';

export function useScenePictures(
  project: { store: ProjectStore; pictures: ScenePicturesApi },
  urls?: PictureUrls,
): ScenePictures | undefined {
  const { store, pictures: api } = project;
  const [pictures, setPictures] = useState<ScenePictures>();
  useEffect(() => {
    const { projectId, scenes } = store.getState().project;
    const made = createScenePictures({ api, projectId, ...(urls && { urls }) });
    setPictures(made);
    void made.load(scenes);
    return () => {
      made.dispose();
      setPictures(undefined);
    };
  }, [store, api, urls]);
  return pictures;
}

const NO_PICTURES = createStore<ScenePicturesState>(() => ({
  loaded: false,
  urls: {},
  pictured: new Map(),
}));

const NO_MEDIA = createStore<SourceReadiness | undefined>(() => undefined);

export function useScenePicture(
  pictures: ScenePictures | undefined,
  sceneId: string | undefined,
): string | undefined {
  return useStore(pictures ?? NO_PICTURES, (state) =>
    sceneId === undefined ? undefined : state.urls[sceneId],
  );
}

export interface PictureTaking {
  pictures: ScenePictures | undefined;
  client: Pick<RenderClient, 'still'>;
  scenes: readonly Scene[];
  rendered: readonly RenderContext[];
  shown: ReadonlySet<string>;
  onAir: boolean;
  media?:
    | Pick<
        StoreApi<SourceReadiness>,
        'getState' | 'getInitialState' | 'subscribe'
      >
    | undefined;
}

function useRetakeStarted(
  pictures: ScenePictures | undefined,
  shown: ReadonlySet<string>,
): void {
  const before = useRef(shown);
  useEffect(() => {
    const started = startedScenes(before.current, shown);
    before.current = shown;
    if (started.length > 0) pictures?.retake(started);
  }, [pictures, shown]);
}

function useNextPicture(taking: PictureTaking): PictureJob | undefined {
  const { pictures, scenes, rendered, onAir } = taking;
  const loaded = useStore(pictures ?? NO_PICTURES, (state) => state.loaded);
  const pictured = useStore(pictures ?? NO_PICTURES, (state) => state.pictured);
  const media = useStore(
    (taking.media ?? NO_MEDIA) as StoreApi<SourceReadiness | undefined>,
  );
  return useMemo(
    () =>
      loaded
        ? nextPicture({ scenes, pictured, rendered, onAir, media })
        : undefined,
    [loaded, scenes, pictured, rendered, onAir, media],
  );
}

function useStillAfterRest(
  pictures: ScenePictures | undefined,
  client: Pick<RenderClient, 'still'>,
  scene: Scene | undefined,
  key: string | undefined,
): void {
  useEffect(() => {
    if (!pictures || !scene || key === undefined) return;
    let current = true;
    const timer = setTimeout(() => {
      void client.still(key, PICTURE_WIDTH).then((picture) => {
        if (current) pictures.took(scene, picture);
      });
    }, PICTURE_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [pictures, client, scene, key]);
}

export function usePictureTaker(
  taking: PictureTaking,
): readonly RenderContext[] {
  const { pictures, client, rendered, shown } = taking;
  useRetakeStarted(pictures, shown);
  const job = useNextPicture(taking);
  useStillAfterRest(pictures, client, job?.scene, job?.key);
  const extra = job?.extra ? job : undefined;
  return useMemo(() => withPictureRender(rendered, extra), [rendered, extra]);
}
