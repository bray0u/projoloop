import { useEffect, useMemo, useRef, useState } from 'react';
import { drivenBy } from '../media/video-timing';
import { useStore } from 'zustand';
import type { Project, Scene, SceneId } from '../../domain/project';
import type { MediaApi } from '../../domain/bridge';
import { DEFAULT_BPM } from '../../domain/definitions/audio';
import { createMediaRuntime, type MediaRuntime } from '../media/media-runtime';
import type { ProjectStore } from '../../domain/project-store';
import {
  remembers,
  renderContexts,
  toRenderSnapshot,
  type RenderContext,
  type RenderSnapshot,
} from '../../domain/render-snapshot';
import type { TimelineRuntime } from '../timeline/timeline-runtime';
import type { RenderClient } from '../render-client';
import type { SessionStore } from '../app/session-store';
import type { GlobalClock } from '../audio/global-clock';
import type { SourceMeter } from '../cost/source-meter';
import { shownScenes, type Picks } from '../../domain/launch';
import type { ScenePictures } from '../pictures/scene-pictures';
import { usePictureTaker } from '../pictures/use-scene-pictures';
import { extentOf, type SceneExtents } from '../../domain/scene-extents';
import { trialContexts, trialKey } from '../../domain/trial';
import { leavingScenes, type Fades } from '../../domain/scene-fades';
import {
  createStageScenes,
  type StageScenes,
  type StageScenesStore,
} from '../arrange/stage-scenes';

const NO_SCENES: ReadonlySet<string> = new Set();
const NO_STAGE = createStageScenes();

export function useShownScenes(
  picks: Picks | undefined,
  fades: Fades | undefined,
): ReadonlySet<string> {
  return useMemo(() => {
    if (!picks) return NO_SCENES;
    const shown = shownScenes(picks);
    for (const scene of fades ? leavingScenes(fades) : []) shown.add(scene);
    return shown;
  }, [picks, fades]);
}

export function useStaged(
  store: StageScenesStore | undefined,
  onAir: boolean,
): StageScenes | undefined {
  const staged = useStore(store ?? NO_STAGE);
  return onAir || staged.size === 0 ? undefined : staged;
}

export function useWithStaged(
  shown: ReadonlySet<string>,
  staged: StageScenes | undefined,
): ReadonlySet<string> {
  return useMemo(() => {
    if (!staged) return shown;
    const all = new Set(shown);
    for (const scene of staged.values()) if (scene !== null) all.add(scene);
    return all;
  }, [shown, staged]);
}

export function useMediaRuntime(
  store: ProjectStore,
  client: RenderClient,
  media: MediaApi,
  played: {
    scenes: { current: readonly SceneId[] };
    keepCameras: boolean | undefined;
    extents: { readonly current: SceneExtents };
  },
  clock: { current: GlobalClock | undefined },
  meter: Pick<SourceMeter, 'frame'> | undefined,
) {
  const runtime = useRef<MediaRuntime | undefined>(undefined);
  const [, ready] = useState(0);
  const playing = played.scenes;
  const sizes = played.extents;
  const kept = played.keepCameras ?? false;
  const keep = useRef(kept);
  useEffect(() => {
    const elements = document.createElement('div');
    elements.className = 'media-elements';
    elements.setAttribute('aria-hidden', 'true');
    document.body.append(elements);
    const created = createMediaRuntime({
      store,
      sceneIds: () => playing.current,
      extent: (sceneId) => extentOf(sizes.current, sceneId),
      keepCameras: () => keep.current,
      api: media,
      client,
      elements,
      beats: () => clock.current?.position(performance.now()) ?? 0,
      bpm: () => clock.current?.status.getState().bpm ?? DEFAULT_BPM,
      meter,
      driven: drivenBy(() => client.drivers?.()),
    });
    runtime.current = created;
    ready((count) => count + 1);
    return () => {
      created.dispose();
      runtime.current = undefined;
      elements.remove();
    };
  }, [store, client, media, playing, sizes, clock, meter]);
  useEffect(() => {
    if (keep.current === kept) return;
    keep.current = kept;
    runtime.current?.refresh();
  }, [kept]);
  return runtime;
}

function useRenderedScenes(
  client: RenderClient,
  project: Project,
  tried: Project,
  extents: SceneExtents,
  contexts: readonly RenderContext[],
  runtime: { readonly current: MediaRuntime | undefined },
  timeline: TimelineRuntime | undefined,
): void {
  useEffect(() => {
    const snapshots = contexts.flatMap((context): RenderSnapshot[] => {
      const made = toRenderSnapshot(
        context.key === trialKey(context.sceneId) ? tried : project,
        context.sceneId,
        extentOf(extents, context.sceneId),
        context.key,
      );
      return made ? [made] : [];
    });
    const preview = contexts[0];
    const held = preview && 'beat' in preview.at ? preview.key : undefined;
    client.scenes(snapshots, preview?.key, held);
    timeline?.setContexts(contexts);
    runtime.current?.refresh();
  }, [client, project, tried, extents, contexts, runtime, timeline]);
}

interface Rendering {
  client: RenderClient;
  project: Project;
  scene: Scene | undefined;
  contexts: readonly RenderContext[];
  inspected: number | undefined;
  shown: ReadonlySet<string>;
  scenes: ReadonlySet<string>;
  previewShown: boolean;
  pictures: ScenePictures | undefined;
  onAir: boolean;
  extents: SceneExtents;
  tried?: Project | undefined;
}

export function useDrawnScenes(
  rendering: Rendering,
  runtime: { readonly current: MediaRuntime | undefined },
  timeline: TimelineRuntime | undefined,
): void {
  const { client, project, scene, contexts, inspected, shown } = rendering;
  const { previewShown, pictures, onAir, extents, tried, scenes } = rendering;
  const rendered = useMemo(
    () =>
      previewShown || !scene || !remembers(scene)
        ? contexts
        : renderContexts(project, {
            preview: undefined,
            inspect: inspected,
            scenes,
            onAir,
          }),
    [previewShown, scene, contexts, project, inspected, scenes, onAir],
  );
  const drawn = usePictureTaker({
    pictures,
    client,
    scenes: project.scenes,
    rendered,
    shown,
    onAir,
    media: runtime.current?.statuses,
  });
  const withTrial = useMemo(
    () => (tried ? trialContexts(drawn, shown) : drawn),
    [tried, drawn, shown],
  );
  useRenderedScenes(
    client,
    project,
    tried ?? project,
    extents,
    withTrial,
    runtime,
    timeline,
  );
}

export function useInspected(
  session: SessionStore,
  shown: SceneId | undefined,
): number | undefined {
  const inspect = useStore(session, (state) => state.inspect);
  useEffect(() => {
    if (inspect && inspect.sceneId !== shown) session.inspect(undefined);
  }, [session, inspect, shown]);
  return inspect?.sceneId === shown ? inspect?.beat : undefined;
}
