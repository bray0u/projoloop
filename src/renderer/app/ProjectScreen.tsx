import { useStore } from 'zustand';
import { MissingMediaLine } from '../scene/inspector/Locate';
import { PerfStrip } from '../perf/PerfStrip';
import { createPerfAsk } from '../perf/perf-services';
import type { ColumnsStore } from './columns-store';
import type { RowOrderStore } from './row-order-store';
import type { Picks } from '../../domain/launch';
import type { OpenProjectView } from './app-controller';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useScenePictures } from '../pictures/use-scene-pictures';
import type { RenderClient } from '../render-client';
import type { LinkReading } from '../../domain/link';
import { useCallback, useEffect, useState } from 'react';
import type { AudioRuntime, Capturer } from '../audio/audio-runtime';
import type { GlobalClock } from '../audio/global-clock';
import type { CostRuntime } from '../cost/cost-runtime';
import { GlyphDefs } from '../controllers/ControlGlyph';
import { SceneView } from '../scene/SceneView';
import { openedScene } from '../scene/shown-scene';
import { TablesProvider, useTableFeed } from '../scene/table-feed';
import type { Devices } from '../controls/controls-runtime';
import { ControlsProvider } from '../bindings/controls-scope';
import { SettingsDialog } from '../settings/SettingsDialog';
import { ShellKeys } from '../help/KeysSheet';
import { MapView } from '../map/MapView';
import { MapGuardProvider, type MapGuard } from '../map/map-guard';
import { useMapGuardValue } from '../map/use-map-guard';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { ShowOnDisplay } from '../output/ShowOnDisplay';
import { ProjectionAnnouncer } from '../output/ProjectionAnnouncer';
import type { MediaRuntime } from '../media/media-runtime';
import { usePlaybackActions } from '../media/playback-actions';
import { RunView } from '../run/RunView';
import type { Place, ShowServices } from '../run/services';
import {
  createStageScenes,
  type StageScenesStore,
} from '../arrange/stage-scenes';
import { useRun } from '../run/use-run';
import { useRemote } from '../run/use-remote';
import type { TimelineRuntime } from '../timeline/timeline-runtime';
import type { Shell } from './shell';
import { bindingPlaces, useControlsScope } from './binding-places';
import { goTo, placeOf, shownWorkspace, type Workspace } from './workspaces';
import { FirstFocusProvider } from './first-focus';
import { ProjectHeader } from './ProjectHeader';
import { RecorderProvider, useShowInMap } from '../output/recorder-context';
import {
  useAudio,
  useBeatClock,
  useControlsRuntime,
  useMidiClock,
  useLinkClock,
  useCostRuntime,
  useFreshHistory,
  useLeavingPrepare,
  useCamerasKept,
  useOnAir,
  useFades,
  usePicks,
  useProjection,
  useRecorderRuntime,
  useReactions,
  useTimeline,
} from './use-project-runtimes';
import type { Fades } from '../../domain/scene-fades';

function useProjectMenu(
  project: OpenProjectView,
  onAir: boolean,
  show: (workspace: Workspace) => void,
): void {
  const { menu } = project;
  useEffect(() => {
    menu.showOnAir(onAir);
  }, [menu, onAir]);
  useEffect(() => menu.onWorkspaceCommand(show), [menu, show]);
}

function runningServices(
  project: OpenProjectView,
  parts: Omit<
    Parameters<typeof showServices>[1],
    'run' | 'projection' | 'clock'
  > & {
    run: Parameters<typeof showServices>[1]['run'] | undefined;
    projection: Parameters<typeof showServices>[1]['projection'] | undefined;
    clock: Parameters<typeof showServices>[1]['clock'] | undefined;
  },
  media: MediaRuntime | undefined,
) {
  const { run, projection, clock } = parts;
  if (!run || !projection || !clock) return undefined;
  return showServices(project, { ...parts, run, projection, clock }, media);
}

export function ProjectScreen({
  project,
  client,
  capture,
  devices,
  shell,
  readLink,
}: {
  project: OpenProjectView;
  client: RenderClient;
  capture: Capturer;
  devices: Devices;
  shell: Shell;
  readLink?: (() => Promise<LinkReading | null>) | undefined;
}) {
  const cost = useCostRuntime(client, shell.quality, shell.frameRate);
  const clock = useBeatClock(project.store);
  const audio = useAudio(project, capture);
  useReactions(project.store, project.session, audio, clock, client, cost.work);
  const controls = useControlsRuntime(
    project,
    devices,
    client,
    cost.work,
    shell.osc.link,
  );
  useMidiClock(controls, clock);
  useLinkClock(readLink, clock);
  const { setModal, openSettings } = shell;
  const setDialogOpen = useCallback(
    (open: boolean) => {
      if (open) openSettings('controllers');
      else setModal(undefined);
    },
    [setModal, openSettings],
  );
  const run = useRun(project.store, clock, controls, client);
  const [workspace, setWorkspace] = useState<Workspace>('prepare');
  const scope = useControlsScope(
    project,
    controls,
    bindingPlaces(
      run,
      () => {
        setDialogOpen(false);
      },
      setWorkspace,
    ),
  );
  const projection = useProjection(project, client, run);
  const recorder = useRecorderRuntime(project, client, projection);
  const showMap = useCallback(() => {
    setWorkspace('map');
  }, []);
  useShowInMap(recorder, showMap);
  const [media, setMedia] = useState<MediaRuntime>();
  usePlaybackActions(project.store, controls, media);
  const onAir = useOnAir(run);
  useProjectMenu(project, onAir, setWorkspace);
  const keepCameras = useCamerasKept(run);
  const picks = usePicks(run);
  const fades = useFades(run);
  const timeline = useTimeline(project.store, clock, client, cost.work);
  const pictures = useScenePictures(project);
  const tables = useTableFeed(project, client);
  useFreshHistory(project.store, client);
  const shownNow = shownWorkspace(workspace, onAir);
  useLeavingPrepare(project, shownNow);
  const mapGuard = useMapGuardValue({
    store: project.store,
    run,
    projection,
    inMap: workspace === 'map',
  });
  const go = (place: Place) => {
    goTo(placeOf(place, onAir), setDialogOpen, setWorkspace);
  };
  const [perfAsk] = useState(createPerfAsk);
  const [stageScenes] = useState(createStageScenes);
  const services = runningServices(
    project,
    {
      run,
      projection,
      clock,
      client,
      controls,
      pictures,
      cost,
      go,
      perfAsk,
      stageScenes,
      recorder,
    },
    media,
  );
  useRemote(shell.remote, project.name, services, () =>
    openedScene(
      project.store.getState().project,
      project.session.getState(),
      shownNow,
    ),
  );
  const graphOn = useStore(shell.perf.graph);
  const openPerformance = () => {
    setWorkspace('run');
    perfAsk.setState(true, true);
  };
  const screen = (
    <div className="project">
      <GlyphDefs />
      <ProjectHeader
        project={project}
        shown={shownNow}
        onAir={onAir}
        onChoose={setWorkspace}
        services={services}
        clock={clock}
        audio={audio}
        shell={shell}
      />
      <MissingMediaLine
        store={project.store}
        api={project.media}
        runtime={media}
      />
      {shell.modal === 'settings' && audio && clock && scope && (
        <SettingsDialog
          section={shell.section}
          onSection={shell.setSection}
          onClose={() => {
            setModal(undefined);
          }}
          theme={shell.theme}
          start={shell.start}
          tooltips={shell.tooltips}
          quality={shell.quality}
          frameRate={shell.frameRate}
          videoDecoding={shell.videoDecoding}
          perfGraph={shell.perf.graph}
          remote={shell.remote}
          osc={shell.osc}
          project={{
            store: project.store,
            audio,
            clock,
            onAir,
            controls: scope,
          }}
        />
      )}
      <ShellKeys shell={shell} onAir={onAir} view={shownNow} />
      {projection && (
        <ProjectionAnnouncer runtime={projection} store={project.store} />
      )}
      <Workspaces
        project={project}
        shown={shownNow}
        client={client}
        services={services}
        projection={projection}
        mapGuard={mapGuard}
        picks={picks}
        fades={fades}
        cost={cost}
        onMediaRuntime={setMedia}
        audio={audio}
        clock={clock}
        timeline={timeline}
        pictures={pictures}
        onAir={onAir}
        keepCameras={keepCameras}
        columns={shell.columns}
        rowOrder={shell.rowOrder}
        stageScenes={stageScenes}
        perfStrip={
          graphOn &&
          ((where: Workspace) => (
            <PerfStrip
              cost={cost}
              load={shell.perf.load}
              shown={shownNow === where}
              onOpen={openPerformance}
            />
          ))
        }
      />
    </div>
  );
  return (
    <ControlsProvider value={scope}>
      <FirstFocusProvider value={project.firstFocus}>
        <RecorderProvider value={recorder}>
          <TablesProvider value={tables}>{screen}</TablesProvider>
        </RecorderProvider>
      </FirstFocusProvider>
    </ControlsProvider>
  );
}

function Workspaces({
  project,
  shown,
  client,
  services,
  projection,
  mapGuard,
  picks,
  fades,
  cost,
  onMediaRuntime,
  audio,
  clock,
  timeline,
  pictures,
  onAir,
  keepCameras,
  columns,
  rowOrder,
  stageScenes,
  perfStrip,
}: {
  audio: AudioRuntime | undefined;
  project: OpenProjectView;
  shown: Workspace;
  client: RenderClient;
  services: ShowServices | undefined;
  projection: ProjectionRuntime | undefined;
  mapGuard: MapGuard;
  picks: Picks | undefined;
  fades: Fades | undefined;
  cost: CostRuntime;
  onMediaRuntime: (media: MediaRuntime | undefined) => void;
  clock: GlobalClock | undefined;
  timeline: TimelineRuntime | undefined;
  pictures: ScenePictures | undefined;
  onAir: boolean;
  keepCameras: boolean;
  columns: ColumnsStore;
  rowOrder: RowOrderStore;
  stageScenes: StageScenesStore;
  perfStrip: false | ((where: Workspace) => React.ReactNode);
}) {
  return (
    <>
      <div className="workspace" hidden={shown !== 'prepare'}>
        <SceneView
          store={project.store}
          session={project.session}
          client={client}
          media={project.media}
          picks={picks}
          fades={fades}
          cost={cost}
          onMediaRuntime={onMediaRuntime}
          audio={audio}
          clock={clock}
          timeline={timeline}
          pictures={pictures}
          onAir={onAir}
          keepCameras={keepCameras}
          previewShown={shown === 'prepare'}
          columns={columns}
          rowOrder={rowOrder}
          projection={projection}
          stageScenes={stageScenes}
          previewActions={
            projection && (
              <ShowOnDisplay store={project.store} runtime={projection} />
            )
          }
          previewUnder={perfStrip && perfStrip('prepare')}
        />
      </div>
      <div className="workspace" hidden={shown !== 'map'}>
        {projection && (
          <MapGuardProvider value={mapGuard}>
            <MapView
              store={project.store}
              runtime={projection}
              client={client}
              pictures={pictures}
              columns={columns}
              picks={picks}
              fades={fades}
            />
          </MapGuardProvider>
        )}
      </div>
      <div className="workspace" hidden={shown !== 'run'}>
        {services && (
          <RunView
            services={services}
            shown={shown === 'run'}
            columns={columns}
            perfStrip={perfStrip && perfStrip('run')}
          />
        )}
      </div>
    </>
  );
}

function showServices(
  project: OpenProjectView,
  parts: Omit<ShowServices, 'store' | 'autosave' | 'media' | 'captures'>,
  media: MediaRuntime | undefined,
): ShowServices {
  return {
    ...parts,
    store: project.store,
    autosave: project.autosave,
    media: media?.statuses,
    captures: media && { runtime: media, api: project.media },
  };
}
