import type { PerfAsk } from '../perf/perf-services';
import type { CostRuntime } from '../cost/cost-runtime';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Autosave } from '../../domain/autosave';
import type { MediaApi } from '../../domain/bridge';
import { preflight, type PreflightResult } from '../../domain/preflight';
import type { RecordState } from '../output/record-runtime';
import type { ProjectStore } from '../../domain/project-store';
import type { GlobalClock } from '../audio/global-clock';
import {
  availability,
  midiClockDevice,
  type ControlsRuntime,
  type ControlsState,
} from '../controls/controls-runtime';
import type { MediaRuntime, MediaStatuses } from '../media/media-runtime';
import type { ProjectionRuntime } from '../output/projection-runtime';
import type { ScenePictures } from '../pictures/scene-pictures';
import type { RenderClient } from '../render-client';
import { preflightInput } from './preflight-input';
import { camerasKept, type RunRuntime } from './run-runtime';
import type { StageScenesStore } from '../arrange/stage-scenes';
import type { Recorder } from '../output/record-runtime';

export type Place = 'prepare' | 'map' | 'controllers';

export interface Captures {
  runtime: Pick<
    MediaRuntime,
    'pickCamera' | 'cameraPairing' | 'pickScreen' | 'screens'
  >;
  api: Pick<MediaApi, 'screenSurfaces'>;
}

export interface ShowServices {
  store: ProjectStore;
  run: RunRuntime;
  projection: ProjectionRuntime;
  clock: GlobalClock;
  autosave: Autosave;
  client: RenderClient;
  media: MediaRuntime['statuses'] | undefined;
  captures?: Captures | undefined;
  controls: ControlsRuntime | undefined;
  pictures?: ScenePictures | undefined;
  cost?: CostRuntime | undefined;
  perfAsk?: PerfAsk | undefined;
  stageScenes?: StageScenesStore | undefined;
  recorder?: Recorder | undefined;
  go: (place: Place) => void;
}

const NO_MEDIA = createStore<MediaStatuses>(() => ({}));
const NO_CONTROLS = createStore<Partial<ControlsState>>(() => ({}));
const NO_RECORDING = createStore<RecordState>(() => ({
  active: undefined,
  note: undefined,
  shown: undefined,
}));

const recordingOf = ({ active }: RecordState) =>
  active && active.phase !== 'choosing' ? active.destinationId : undefined;

type PreflightParts = Parameters<typeof preflightInput>[0];

function resultsOf(
  services: ShowServices,
  read: {
    project: PreflightParts['project'];
    show: PreflightParts['run'] & Parameters<typeof camerasKept>[0];
    outputs: PreflightParts['projection'];
    health: PreflightParts['clock'];
    saveFailed: boolean;
    media: MediaStatuses;
    controls: ControlsState;
    recording: string | undefined;
  },
): PreflightResult[] {
  return preflight(
    preflightInput({
      project: read.project,
      run: read.show,
      projection: read.outputs,
      clock: read.health,
      media: read.media,
      saveFailed: read.saveFailed,
      controllers: (id) =>
        services.controls
          ? availability(read.controls, id as never)
          : { state: 'disconnected' },
      clockDevice: services.controls
        ? midiClockDevice(read.controls)
        : undefined,
      keptCameras: camerasKept(read.show),
      recording: read.recording,
    }),
  );
}

export function usePreflight(services: ShowServices): PreflightResult[] {
  const { store, run, projection, clock, autosave } = services;
  const project = useStore(store, (state) => state.project);
  const show = useStore(run);
  const outputs = useStore(projection);
  const health = useStore(clock.status, (state) => state.health);
  const saveFailed = useStore(autosave, (state) => state.state === 'failed');
  const media = useStore(services.media ?? NO_MEDIA);
  const controls = useStore(
    (services.controls?.state ?? NO_CONTROLS) as StoreApi<ControlsState>,
  );
  const recording = useStore(services.recorder ?? NO_RECORDING, recordingOf);
  return resultsOf(services, {
    project,
    show,
    outputs,
    health,
    saveFailed,
    media,
    controls,
    recording,
  });
}

export function preflightNow(services: ShowServices): PreflightResult[] {
  return resultsOf(services, {
    project: services.store.getState().project,
    show: services.run.getState(),
    outputs: services.projection.getState(),
    health: services.clock.status.getState().health,
    saveFailed: services.autosave.getState().state === 'failed',
    media: (services.media ?? NO_MEDIA).getState(),
    controls: (
      (services.controls?.state ?? NO_CONTROLS) as StoreApi<ControlsState>
    ).getState(),
    recording: recordingOf((services.recorder ?? NO_RECORDING).getState()),
  });
}
