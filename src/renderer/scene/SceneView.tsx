import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { Project, Scene, SceneId } from '../../domain/project';
import type { MediaApi } from '../../domain/bridge';
import type { MediaRuntime } from '../media/media-runtime';
import type { AudioRuntime } from '../audio/audio-runtime';
import type { ProjectStore } from '../../domain/project-store';
import {
  renderContexts,
  toRenderSnapshot,
  type RenderContext,
} from '../../domain/render-snapshot';
import type { TimelineRuntime } from '../timeline/timeline-runtime';
import { TimelineView } from '../timeline/TimelineView';
import {
  NOTHING,
  type TimelineSelection,
} from '../timeline/timeline-selection';
import { followChange } from './follow-selection';
import type { RenderClient } from '../render-client';
import type { SessionStore } from '../app/session-store';
import { useFocusTargets, type FocusTargets } from './LayersPanel';
import { SceneBar } from './SceneBar';
import type { GlobalClock } from '../audio/global-clock';
import type { CostRuntime } from '../cost/cost-runtime';
import type { Picks } from '../../domain/launch';
import type { ScenePictures } from '../pictures/scene-pictures';
import { createColumnsStore, type ColumnsStore } from '../app/columns-store';
import {
  createRowOrderStore,
  type RowOrderStore,
} from '../app/row-order-store';
import { useMediaHold } from '../media/media-hold';
import {
  useDrawnScenes,
  useInspected,
  useMediaRuntime,
  useShownScenes,
  useStaged,
  useWithStaged,
} from './use-scene-rendering';
import type { StageScenes, StageScenesStore } from '../arrange/stage-scenes';
import { SceneEditor } from './SceneEditor';
import { shownPart } from '../timeline/timeline-rows';
import { extentOf, type SceneExtents } from '../../domain/scene-extents';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { useSceneExtents } from '../output/use-scene-extents';
import { useTriedProject } from './preview-cover';
import { shownScene } from './shown-scene';
import type { Fades } from '../../domain/scene-fades';

export interface SceneViewProps {
  store: ProjectStore;
  session: SessionStore;
  client: RenderClient;
  media: MediaApi;
  newId?: () => string;
  picks?: Picks | undefined;
  fades?: Fades | undefined;
  timeline?: TimelineRuntime | undefined;
  previewShown: boolean;
  previewActions?: React.ReactNode;
  previewUnder?: React.ReactNode;
  onMediaRuntime?: (runtime: MediaRuntime | undefined) => void;
  audio?: AudioRuntime | undefined;
  clock?: GlobalClock | undefined;
  pictures?: ScenePictures | undefined;
  onAir: boolean;
  keepCameras?: boolean | undefined;
  cost?: CostRuntime | undefined;
  projection?: ProjectionRuntime | undefined;
  columns?: ColumnsStore | undefined;
  rowOrder?: RowOrderStore | undefined;
  stageScenes?: StageScenesStore | undefined;
}

const randomId = () => crypto.randomUUID();

const scenesOf = (contexts: readonly RenderContext[]): SceneId[] => [
  ...new Set(contexts.map((context) => context.sceneId)),
];

function applyFollow(
  follow: NonNullable<ReturnType<typeof followChange>>,
  session: SessionStore,
  focus: FocusTargets,
): void {
  if (follow.selection === undefined) {
    if (follow.focus === 'add') {
      session.selectScene(follow.sceneId);
      focus.focusAdd(follow.sceneId);
      return;
    }
    session.select(undefined);
    focus.focusAddLayer();
    return;
  }
  session.select(follow.selection);
  if (follow.focus === 'row') focus.focusRow(follow.selection.id);
  if (follow.focus === 'add' && follow.selection.kind === 'layer') {
    focus.focusAdd(follow.selection.id);
  }
}

function useFollowSelection(
  store: ProjectStore,
  session: SessionStore,
  focus: FocusTargets,
): void {
  useEffect(
    () =>
      store.subscribe((next, previous) => {
        const follow = followChange(
          previous,
          next,
          session.getState().selection,
        );
        if (follow) applyFollow(follow, session, focus);
      }),
    [store, session, focus],
  );
}

function useRenders(
  project: Project,
  scene: Scene | undefined,
  session: SessionStore,
  show: {
    picks: Picks | undefined;
    fades: Fades | undefined;
    staged: StageScenes | undefined;
  },
  onAir: boolean,
  extents: SceneExtents,
) {
  const sceneId = scene?.id;
  const inspected = useInspected(session, sceneId);
  const shown = useShownScenes(show.picks, show.fades);
  const scenes = useWithStaged(shown, show.staged);
  const contexts = useMemo(
    () =>
      renderContexts(project, {
        preview: sceneId,
        inspect: inspected,
        scenes,
        onAir,
      }),
    [project, sceneId, inspected, scenes, onAir],
  );
  const snapshot = useMemo(
    () =>
      scene && toRenderSnapshot(project, scene.id, extentOf(extents, scene.id)),
    [project, scene, extents],
  );
  return {
    inspected,
    shown,
    scenes,
    contexts,
    snapshot,
    previewKey: contexts[0]?.key,
  };
}

export function SceneView({
  store,
  session,
  client,
  newId = randomId,
  media,
  picks,
  fades,
  onMediaRuntime,
  audio,
  clock,
  timeline,
  previewShown,
  previewActions,
  previewUnder,
  pictures,
  onAir,
  keepCameras,
  cost,
  projection,
  columns: givenColumns,
  rowOrder: givenRowOrder,
  stageScenes,
}: SceneViewProps) {
  const [ownColumns] = useState(createColumnsStore);
  const columns = givenColumns ?? ownColumns;
  const [ownRowOrder] = useState(createRowOrderStore);
  const rowOrder = givenRowOrder ?? ownRowOrder;
  const project = useStore(store, (state) => state.project);
  const selection = useStore(session, (state) => state.selection);
  const chosen = useStore(session, (state) => state.sceneId);
  const focus = useFocusTargets();
  const points = useState<TimelineSelection>(NOTHING);
  const scene = shownScene(project, selection, chosen);
  const staged = useStaged(stageScenes, onAir);
  const extents = useSceneExtents(store, projection, picks, fades, staged);
  const { inspected, shown, scenes, contexts, snapshot, previewKey } =
    useRenders(
      project,
      scene,
      session,
      { picks, fades, staged },
      onAir,
      extents,
    );
  const playing = useRef<readonly SceneId[]>(scenesOf(contexts));
  playing.current = scenesOf(contexts);
  const sizes = useRef(extents);
  sizes.current = extents;
  const beatClock = useRef(clock);
  beatClock.current = clock;
  const runtime = useMediaRuntime(
    store,
    client,
    media,
    { scenes: playing, keepCameras, extents: sizes },
    beatClock,
    cost?.media,
  );
  useMediaHold(runtime, project, scene?.id, {
    paused: inspected !== undefined,
    onAir,
    shown,
  });
  const tell = useRef(onMediaRuntime);
  tell.current = onMediaRuntime;
  useEffect(() => {
    tell.current?.(runtime.current);
  });

  const { tried, cover } = useTriedProject(
    session,
    client,
    previewKey,
    project,
  );

  useDrawnScenes(
    {
      client,
      project,
      scene,
      contexts,
      inspected,
      shown,
      scenes,
      previewShown,
      pictures,
      onAir,
      extents,
      tried,
    },
    runtime,
    timeline,
  );
  useFollowSelection(store, session, focus);

  if (!scene || !snapshot) return null;

  return (
    <div className="prepare">
      <SceneBar
        project={project}
        scene={scene}
        store={store}
        session={session}
        newId={newId}
        pictures={pictures}
        clock={clock}
      >
        <SceneEditor
          timeline={(side) => (
            <TimelineView
              project={project}
              scene={scene}
              store={store}
              session={session}
              clock={clock}
              newId={newId}
              part={shownPart(scene, selection)}
              points={points}
              side={side}
              onGoTo={(target) => {
                focus.focusRow(target.id);
                session.select(target);
              }}
            />
          )}
          project={project}
          scene={scene}
          snapshot={snapshot}
          store={store}
          session={session}
          client={client}
          media={media}
          runtime={runtime.current}
          selection={selection}
          focus={focus}
          newId={newId}
          renders={
            contexts.filter((context) => context.sceneId === scene.id).length
          }
          previewKey={previewKey}
          previewCover={cover.picture}
          previewActions={previewActions}
          previewUnder={previewUnder}
          previewShown={previewShown}
          audio={audio}
          clock={clock}
          cost={cost}
          onAir={onAir}
          columns={columns}
          rowOrder={rowOrder}
        />
      </SceneBar>
    </div>
  );
}
