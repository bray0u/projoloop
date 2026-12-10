import { createStore, type StoreApi } from 'zustand/vanilla';
import type { SceneId } from '../../domain/project';
import {
  RENDER_QUALITY_DEFAULT,
  type RenderQuality,
} from '../../domain/render-quality';
import { FRAME_RATE_DEFAULT, type FrameRate } from '../../domain/frame-rate';
import type { DrawOwner, FrameCost } from '../../runtime/frame-cost';
import { displayFrames, everyMs } from '../display-frames';
import type { RecentFrame } from '../perf/perf-strip';
import { refreshRate } from '../refresh-rate';
import type { RenderClient } from '../render-client';
import {
  captureResult,
  totals,
  type CaptureResult,
  type Totals,
  type WindowSample,
} from './cost-model';
import {
  createSourceMeter,
  mergedSamples,
  type SourceMeter,
} from './source-meter';
import {
  createWorkMeter,
  noWork,
  WORKS,
  type Work,
  type WorkMeter,
} from './work-meter';

export type CaptureScope =
  { kind: 'show' } | { kind: 'scene'; sceneId: SceneId };

export const CAPTURE_SECONDS = [2, 5, 10] as const;
export type CaptureSeconds = (typeof CAPTURE_SECONDS)[number];
export const DEFAULT_SECONDS: CaptureSeconds = 5;

export interface DoneCapture {
  stage: 'done';
  scope: CaptureScope;
  seconds: CaptureSeconds;
  quality: RenderQuality;
  result: CaptureResult;
}

export type Capture =
  | { stage: 'idle' }
  | {
      stage: 'running';
      scope: CaptureScope;
      seconds: CaptureSeconds;
      quality: RenderQuality;
      left: number;
      previous?: DoneCapture | undefined;
    }
  | DoneCapture;

export interface CostState {
  totals: Totals | undefined;
  capture: Capture;
}

export interface CostRuntime {
  state: StoreApi<CostState>;
  work: WorkMeter;
  media: SourceMeter;
  quality(): RenderQuality;
  watch(keepMs?: () => number): () => void;
  start(capture: {
    scope: CaptureScope;
    seconds: CaptureSeconds;
    keep?: (owner: DrawOwner) => boolean;
  }): void;
  stop(): void;
  clear(): void;
  recent(): readonly RecentFrame[];
}

function gpuOf({ gpu }: FrameCost): number | undefined {
  if (typeof gpu !== 'object') return undefined;
  return gpu.draws.reduce((sum, { ms }) => sum + ms, gpu.betweenMs);
}

export const TICK_MS = 250;
export const TOTALS_MS = 500;

interface Stretch {
  frames: FrameCost[];
  elapsedMs: number;
  workMs: Record<Work, number>;
  sources: WindowSample['sources'];
}

const emptyStretch = (): Stretch => ({
  frames: [],
  elapsedMs: 0,
  workMs: noWork(),
  sources: [],
});

function grown(
  stretch: Stretch,
  tick: Pick<Stretch, 'elapsedMs' | 'workMs' | 'sources'>,
): Stretch {
  return {
    frames: stretch.frames,
    elapsedMs: stretch.elapsedMs + tick.elapsedMs,
    workMs: Object.fromEntries(
      WORKS.map((name) => [name, stretch.workMs[name] + tick.workMs[name]]),
    ) as Record<Work, number>,
    sources: mergedSamples(stretch.sources, tick.sources),
  };
}

function createBudget(now: () => number, frameRate: () => FrameRate) {
  let times: number[] = [];
  let hz = 60;
  return {
    frame: (): void => {
      times.push(now());
      const measured = refreshRate(times);
      if (measured === undefined) return;
      hz = measured;
      times = [];
    },
    restart: (): void => {
      times = [];
    },
    ms: () => 1000 / Math.min(hz, frameRate()),
  };
}

type Tick = Pick<Stretch, 'elapsedMs' | 'workMs' | 'sources'>;

function createTotalsWatch(
  state: StoreApi<CostState>,
  sample: (stretch: Stretch) => WindowSample,
  now: () => number,
) {
  let watchers = 0;
  let watched = emptyStretch();
  const keeps = new Set<() => number>();
  let recent: RecentFrame[] = [];
  return {
    active: () => watchers > 0,
    recent: (): readonly RecentFrame[] => recent,
    add: (keepMs: () => number): void => {
      watchers += 1;
      keeps.add(keepMs);
      if (watchers === 1) watched = emptyStretch();
    },
    remove: (keepMs: () => number): void => {
      watchers -= 1;
      keeps.delete(keepMs);
      if (watchers > 0) return;
      state.setState({ totals: undefined });
      recent = [];
    },
    frame: (cost: FrameCost): void => {
      if (watchers === 0) return;
      watched.frames.push(cost);
      const at = now();
      const from = at - Math.max(0, ...[...keeps].map((keepMs) => keepMs()));
      recent = recent.filter((frame) => frame.atMs >= from);
      if (from < at) {
        recent.push({ atMs: at, cpuMs: cost.prepareMs, gpuMs: gpuOf(cost) });
      }
    },
    tick: (since: Tick): void => {
      if (watchers === 0) return;
      watched = grown(watched, since);
      if (watched.elapsedMs < TOTALS_MS) return;
      state.setState({ totals: totals(watched.frames, sample(watched)) });
      watched = emptyStretch();
    },
  };
}

const finished = (capture: Capture) =>
  capture.stage === 'done' ? capture : undefined;

const afterStop = (capture: Capture): Capture =>
  (capture.stage === 'running' ? capture.previous : undefined) ?? {
    stage: 'idle',
  };

function createCaptureRun(
  state: StoreApi<CostState>,
  sample: (stretch: Stretch) => WindowSample,
) {
  let running:
    | { stretch: Stretch; ends: number; keep: (owner: DrawOwner) => boolean }
    | undefined;

  function finish(capture: Extract<Capture, { stage: 'running' }>): void {
    if (!running) return;
    const { stretch, keep } = running;
    running = undefined;
    const result = captureResult(stretch.frames, sample(stretch), keep);
    const { scope, seconds, quality } = capture;
    state.setState({
      capture: { stage: 'done', scope, seconds, quality, result },
    });
  }

  return {
    active: () => running !== undefined,
    start: (
      capture: Parameters<CostRuntime['start']>[0],
      time: number,
      quality: RenderQuality,
    ): void => {
      const { scope, seconds, keep = () => true } = capture;
      running = {
        stretch: emptyStretch(),
        ends: time + seconds * 1000,
        keep,
      };
      const previous = finished(state.getState().capture);
      state.setState({
        capture: {
          stage: 'running',
          scope,
          seconds,
          quality,
          left: seconds,
          previous,
        },
      });
    },
    stop: (): void => {
      running = undefined;
      state.setState({ capture: afterStop(state.getState().capture) });
    },
    clear: (): void => {
      if (state.getState().capture.stage !== 'done') return;
      state.setState({ capture: { stage: 'idle' } });
    },
    frame: (cost: FrameCost): void => {
      running?.stretch.frames.push(cost);
    },
    tick: (since: Tick, time: number): void => {
      const { capture } = state.getState();
      if (!running || capture.stage !== 'running') return;
      running.stretch = grown(running.stretch, since);
      if (time >= running.ends) {
        finish(capture);
        return;
      }
      const left = Math.ceil((running.ends - time) / 1000);
      if (capture.left !== left) {
        state.setState({ capture: { ...capture, left } });
      }
    },
  };
}

function once(run: () => void): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    run();
  };
}

export function createCostRuntime(options: {
  client: Pick<RenderClient, 'measure'>;
  now?: () => number;
  every?: (ms: number, run: () => void) => () => void;
  frames?: (tick: () => void) => () => void;
  quality?: () => RenderQuality;
  frameRate?: () => FrameRate;
}): CostRuntime {
  const {
    client,
    quality = () => RENDER_QUALITY_DEFAULT,
    frameRate = () => FRAME_RATE_DEFAULT,
    now = () => performance.now(),
    every = everyMs,
    frames = displayFrames,
  } = options;
  const state = createStore<CostState>(() => ({
    totals: undefined,
    capture: { stage: 'idle' },
  }));
  const work = createWorkMeter(now);
  const media = createSourceMeter();
  const budget = createBudget(now, frameRate);
  const sample = (stretch: Stretch): WindowSample => ({
    elapsedMs: stretch.elapsedMs,
    budgetMs: budget.ms(),
    workMs: stretch.workMs,
    sources: stretch.sources,
  });
  const watch = createTotalsWatch(state, sample, now);
  const capture = createCaptureRun(state, sample);
  let active: (() => void) | undefined;
  let lastTick = 0;

  function tick(): void {
    const time = now();
    const since = {
      elapsedMs: time - lastTick,
      workMs: work.take(),
      sources: media.take(),
    };
    lastTick = time;
    watch.tick(since);
    capture.tick(since, time);
    sync();
  }

  function measure(): () => void {
    work.take();
    media.take();
    lastTick = now();
    budget.restart();
    client.measure((cost) => {
      watch.frame(cost);
      capture.frame(cost);
    });
    const stops = [every(TICK_MS, tick), frames(budget.frame)];
    return () => {
      for (const stop of stops) stop();
      client.measure(undefined);
    };
  }

  function sync(): void {
    const wanted = watch.active() || capture.active();
    if (wanted && !active) active = measure();
    if (!wanted && active) {
      active();
      active = undefined;
    }
  }

  return {
    state,
    work,
    media,
    quality,
    watch(keepMs = () => 0) {
      watch.add(keepMs);
      sync();
      return once(() => {
        watch.remove(keepMs);
        sync();
      });
    },
    start(asked) {
      if (capture.active()) return;
      capture.start(asked, now(), quality());
      sync();
    },
    stop() {
      if (!capture.active()) return;
      capture.stop();
      sync();
    },
    clear: capture.clear,
    recent: watch.recent,
  };
}
