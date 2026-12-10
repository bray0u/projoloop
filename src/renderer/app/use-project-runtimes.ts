import type { Picks } from '../../domain/launch';
import type { OpenProjectView } from './app-controller';
import type { RenderClient } from '../render-client';
import type { OscStore } from './osc-store';
import type { RenderQualityStore } from './render-quality-store';
import type { FrameRateStore } from './frame-rate-store';
import { useEffect, useMemo, useState } from 'react';
import type { ProjectStore } from '../../domain/project-store';
import {
  createAudioRuntime,
  type AudioRuntime,
  type Capturer,
} from '../audio/audio-runtime';
import { savedSettings } from '../audio/clock-runtime';
import { createGlobalClock, type GlobalClock } from '../audio/global-clock';
import { createBeatFeed } from '../audio/beat-feed';
import { clockMessage } from '../audio/midi-clock';
import { feedLink } from '../audio/link-feed';
import type { LinkReading } from '../../domain/link';
import { createBeatFollower, DETECT_EVERY_MS } from '../audio/beat-follower';
import { createReactionRuntime } from '../audio/reaction-runtime';
import type { SessionStore } from './session-store';
import { createCostRuntime, type CostRuntime } from '../cost/cost-runtime';
import { timedSchedule, type WorkMeter } from '../cost/work-meter';
import { showClock } from '../display-frames';
import {
  createControlsRuntime,
  type ControlsRuntime,
  type Devices,
} from '../controls/controls-runtime';
import { useRunState } from '../map/use-map-guard';
import {
  createProjectionRuntime,
  type ProjectionRuntime,
} from '../output/projection-runtime';
import { projectionWindows } from '../output/projection-window';
import { closeRefuser, useOutputCloseStore } from './output-close-store';
import {
  createRecorder,
  recordNames,
  type Recorder,
} from '../output/record-runtime';
import { camerasKept, type RunRuntime } from '../run/run-runtime';
import {
  createTimelineRuntime,
  type TimelineRuntime,
} from '../timeline/timeline-runtime';
import type { Workspace } from './workspaces';
import type { Fades } from '../../domain/scene-fades';

export function useProjection(
  project: OpenProjectView,
  client: RenderClient,
  run: RunRuntime | undefined,
): ProjectionRuntime | undefined {
  const [runtime, setRuntime] = useState<ProjectionRuntime>();
  const closable = useOutputCloseStore();
  useEffect(() => {
    const made = createProjectionRuntime({
      store: project.store,
      api: project.displays,
      client,
      openWindow: projectionWindows(
        window,
        client,
        closeRefuser(run, closable),
      ),
      show: run,
    });
    setRuntime(made);
    return () => {
      made.dispose();
    };
  }, [project, client, run, closable]);
  return runtime;
}

export function useOnAir(run: RunRuntime | undefined): boolean {
  return useRunState(run, (state) => state.onAir, false);
}

export function useCamerasKept(run: RunRuntime | undefined): boolean {
  return useRunState(run, camerasKept, false);
}

export function usePicks(run: RunRuntime | undefined): Picks | undefined {
  return useRunState(run, (state) => state.picks, undefined);
}

export function useFades(run: RunRuntime | undefined): Fades | undefined {
  return useRunState(run, (state) => state.fades, undefined);
}

export function useLeavingPrepare(
  project: OpenProjectView,
  shown: Workspace,
): void {
  const { session } = project;
  useEffect(() => {
    if (shown !== 'prepare') session.inspect(undefined);
  }, [session, shown]);
}

export function useCostRuntime(
  client: RenderClient,
  quality: RenderQualityStore,
  frameRate: FrameRateStore,
): CostRuntime {
  const cost = useMemo(
    () =>
      createCostRuntime({
        client,
        quality: () => quality.getState(),
        frameRate: () => frameRate.getState(),
      }),
    [client, quality, frameRate],
  );
  useEffect(
    () => () => {
      cost.stop();
    },
    [cost],
  );
  return cost;
}

export function useFreshHistory(
  store: ProjectStore,
  client: RenderClient,
): void {
  useEffect(() => {
    client.resetHistory({});
  }, [store, client]);
}

export function useTimeline(
  store: ProjectStore,
  clock: GlobalClock | undefined,
  client: RenderClient,
  work: WorkMeter,
): TimelineRuntime | undefined {
  const [runtime, setRuntime] = useState<TimelineRuntime>();
  useEffect(() => {
    if (!clock) return undefined;
    const made = createTimelineRuntime({
      store,
      clock,
      client,
      schedule: timedSchedule(work, 'timeline', showClock.next),
    });
    const beats = createBeatFeed({
      store,
      clock,
      client,
      schedule: timedSchedule(work, 'timeline', showClock.next),
    });
    setRuntime(made);
    return () => {
      made.dispose();
      beats.dispose();
    };
  }, [store, clock, client, work]);
  return runtime;
}

export function useControlsRuntime(
  project: OpenProjectView,
  devices: Devices,
  client: RenderClient,
  work: WorkMeter,
  osc: OscStore['link'],
): ControlsRuntime | undefined {
  const [runtime, setRuntime] = useState<ControlsRuntime>();
  useEffect(() => {
    const made = createControlsRuntime({
      store: project.store,
      api: project.controllers,
      ...(osc ? { osc } : {}),
      devices: {
        ...devices,
        frame: (tick) =>
          devices.frame((time) => {
            work.time('controllers', () => {
              tick(time);
            });
          }),
      },
      client,
    });
    setRuntime(made);
    return () => {
      made.dispose();
    };
  }, [project, devices, client, work, osc]);
  return runtime;
}

const MIDI_CHECK_EVERY_MS = 500;

export function useMidiClock(
  controls: ControlsRuntime | undefined,
  clock: GlobalClock | undefined,
): void {
  useEffect(() => {
    if (!controls || !clock) return undefined;
    const stop = controls.onClock((status, time) => {
      const message = clockMessage(status);
      if (message) clock.saved.midi(message, time);
    });
    const timer = setInterval(() => {
      clock.saved.checkMidi(performance.now());
    }, MIDI_CHECK_EVERY_MS);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [controls, clock]);
}

export function useLinkClock(
  readLink: (() => Promise<LinkReading | null>) | undefined,
  clock: GlobalClock | undefined,
): void {
  useEffect(() => {
    if (!clock) return undefined;
    const status = clock.saved.status;
    return feedLink({
      source: {
        get: () => status.getState().source,
        subscribe: (listener) =>
          status.subscribe((is, was) => {
            if (is.source !== was.source) listener(is.source);
          }),
      },
      read: readLink,
      hand: (reading, time) => {
        clock.saved.link(reading, time);
      },
      now: () => performance.now(),
      later: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => {
          clearTimeout(timer);
        };
      },
    });
  }, [readLink, clock]);
}

export function useBeatClock(store: ProjectStore): GlobalClock | undefined {
  const [clock, setClock] = useState<GlobalClock>();
  useEffect(() => {
    const made = createGlobalClock({ store });
    setClock(made);
    return () => {
      made.dispose();
    };
  }, [store]);
  return clock;
}

export function useReactions(
  store: ProjectStore,
  session: SessionStore,
  audio: AudioRuntime | undefined,
  clock: GlobalClock | undefined,
  client: RenderClient,
  work: WorkMeter,
): void {
  useEffect(() => {
    if (!audio || !clock) return undefined;
    const reactions = createReactionRuntime({
      store,
      session,
      audio,
      clock,
      client,
      schedule: timedSchedule(work, 'reactions', showClock.next),
    });
    const follower = createBeatFollower({
      settings: savedSettings(store),
      audio,
      clock: clock.saved,
      every: (run) => {
        const timer = setInterval(() => {
          work.time('beat', run);
        }, DETECT_EVERY_MS);
        return () => {
          clearInterval(timer);
        };
      },
    });
    return () => {
      follower.dispose();
      reactions.dispose();
      client.offsets({});
    };
  }, [store, session, audio, clock, client, work]);
}

export function useAudio(
  project: OpenProjectView,
  capture: Capturer,
): AudioRuntime | undefined {
  const [audio, setAudio] = useState<AudioRuntime>();
  useEffect(() => {
    const made = createAudioRuntime({
      store: project.store,
      api: project.audio,
      capture,
    });
    setAudio(made);
    return () => {
      made.dispose();
    };
  }, [project, capture]);
  return audio;
}

export function useRecorderRuntime(
  project: OpenProjectView,
  client: RenderClient,
  projection: ProjectionRuntime | undefined,
): Recorder | undefined {
  const [recorder, setRecorder] = useState<Recorder>();
  useEffect(() => {
    if (!projection) return undefined;
    const made = createRecorder({
      port: client.record,
      api: project.records,
      projection,
      names: recordNames(project.name, project.store),
      now: () => performance.now(),
      date: () => new Date(),
    });
    const forget = project.leaving.add(() => made.stop());
    setRecorder(made);
    return () => {
      forget();
      void made.dispose();
    };
  }, [project, client, projection]);
  return recorder;
}
