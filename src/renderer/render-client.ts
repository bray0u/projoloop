import { createStore, type StoreApi } from 'zustand/vanilla';
import type { CubeLut } from '../domain/cube-lut';
import type { EffectId, LayerId, SourceId } from '../domain/project';
import type { FrameRate } from '../domain/frame-rate';
import type { RenderQuality } from '../domain/render-quality';
import type {
  OutputSnapshot,
  OutputSurface,
  RenderSnapshot,
} from '../domain/render-snapshot';
import type { Live, Offsets } from '../runtime/apply-offsets';
import type { FrameCost } from '../runtime/frame-cost';
import type { ShaderHold } from '../runtime/shader-pictures';
import type { ShaderState } from '../runtime/shader-runner';
import { nextFreeze, type Frozen } from '../runtime/freeze';
import type {
  CanvasTarget,
  FadeFractionById,
  FromRenderWorker,
  PictureFrame,
  PictureMix,
  PictureSlot,
  RecordNews,
  RenderStatus,
  TimelineFrame,
  HistoryReset,
  ToRenderWorker,
} from '../runtime/render-protocol';

export type PreviewStatus = RenderStatus | { state: 'checking' };

export interface CanvasHandle {
  resize(width: number, height: number): void;
  release(): void;
}

export interface SentDrivers {
  offsets: Offsets;
  live: Live;
  timeline?: TimelineFrame;
}

export type ShaderStates = Readonly<Record<string, ShaderState>>;

export interface ShaderGate {
  setUnprovenListener(listener: (keys: string[]) => void): void;
  allow(keys: string[]): void;
  hold(held: ShaderHold): void;
}

export interface RecordPort {
  start(destinationId: string, hear: (news: RecordNews) => void): void;
  stop(): void;
}

export const NOTHING_FROZEN = createStore<Frozen<SentDrivers> | undefined>(
  () => undefined,
);

export const NOTHING_DRAWN = createStore<string | undefined>(() => undefined);

export interface RenderClient {
  attach(canvas: HTMLCanvasElement, target?: CanvasTarget): CanvasHandle;
  scenes(
    snapshots: RenderSnapshot[],
    preview: string | undefined,
    held?: string,
  ): void;
  outputs(outputs: OutputSnapshot[]): void;
  stage(surfaces: OutputSurface[]): void;
  frame(sourceId: SourceId, frame: PictureFrame, slot?: PictureSlot): void;
  clear(sourceId: SourceId, slot?: PictureSlot): void;
  mix(sourceId: SourceId, mix: PictureMix): void;
  offsets(offsets: Offsets): void;
  live(live: Live): void;
  drivers?: () => SentDrivers;
  frozen?: Pick<
    StoreApi<Frozen<SentDrivers> | undefined>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  timeline(values: TimelineFrame): void;
  beat(beat: number): void;
  table(file: string, table: CubeLut | undefined): void;
  fades(progress: FadeFractionById): void;
  quality(quality: RenderQuality): void;
  frameRate(rate: FrameRate): void;
  resetHistory(reset: HistoryReset): void;
  showMask(owner: EffectId | LayerId | undefined): void;
  still(
    key: string,
    width: number,
    options?: { exact: boolean },
  ): Promise<Blob | undefined>;
  measure(listener: ((cost: FrameCost) => void) | undefined): void;
  shaderStill?: (
    sourceId: SourceId,
    width: number,
  ) => Promise<Blob | undefined>;
  checkShaders?: (fragments: string[]) => Promise<(string | undefined)[]>;
  shaders?: Pick<StoreApi<ShaderStates>, 'getState' | 'subscribe'>;
  drawn?: Pick<
    StoreApi<string | undefined>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  shaderGate?: ShaderGate;
  record?: RecordPort;
  onStatus(listener: (status: PreviewStatus) => void): () => void;
}

export interface RenderWorkerPort {
  postMessage(message: ToRenderWorker, transfer?: Transferable[]): void;
  addEventListener(
    type: 'message',
    listener: (event: { data: FromRenderWorker }) => void,
  ): void;
}

type WorkerMessages = {
  [Message in FromRenderWorker as Message['type']]: Message;
};

type Hearers = {
  [Type in keyof WorkerMessages]: (data: WorkerMessages[Type]) => void;
};

function hearWith<Type extends keyof WorkerMessages>(
  hearers: Hearers,
  data: { [Each in Type]: WorkerMessages[Each] }[Type] & { type: Type },
): void {
  hearers[data.type](data);
}

function canvasAttacher(
  worker: RenderWorkerPort,
  handed: (target: CanvasTarget) => void,
): RenderClient['attach'] {
  const attached = new WeakMap<
    HTMLCanvasElement,
    { releasing: boolean; handle: CanvasHandle }
  >();
  let canvases = 0;
  return (canvas, target = { kind: 'preview' }) => {
    const known = attached.get(canvas);
    if (known) {
      known.releasing = false;
      return known.handle;
    }
    canvases += 1;
    const id = `canvas-${String(canvases)}`;
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage({ type: 'canvas', id, target, canvas: offscreen }, [
      offscreen,
    ]);
    handed(target);
    const entry = {
      releasing: false,
      handle: {
        resize(width, height) {
          worker.postMessage({ type: 'resize', id, width, height });
        },
        release() {
          entry.releasing = true;
          queueMicrotask(() => {
            if (!entry.releasing) return;
            attached.delete(canvas);
            worker.postMessage({ type: 'release', id });
          });
        },
      } satisfies CanvasHandle,
    };
    attached.set(canvas, entry);
    return entry.handle;
  };
}

function asker<Answer>() {
  const waiting = new Map<number, (answer: Answer) => void>();
  let requests = 0;
  return {
    ask(send: (request: number) => void): Promise<Answer> {
      requests += 1;
      const request = requests;
      return new Promise((resolve) => {
        waiting.set(request, resolve);
        send(request);
      });
    },
    answer(request: number, answer: Answer) {
      waiting.get(request)?.(answer);
      waiting.delete(request);
    },
  };
}

function forgetsDrawn(
  drawn: StoreApi<string | undefined>,
): (target: CanvasTarget) => void {
  return (target) => {
    if (target.kind === 'preview') drawn.setState(undefined, true);
  };
}

export function createRenderClient(worker: RenderWorkerPort): RenderClient {
  const listeners = new Set<(status: PreviewStatus) => void>();
  let status: PreviewStatus = { state: 'checking' };

  const stills = asker<Blob | undefined>();
  const checks = asker<(string | undefined)[]>();
  const shaders = createStore<ShaderStates>(() => ({}));
  let unproven: string[] = [];
  let hearUnproven: ((keys: string[]) => void) | undefined;
  let measuring: ((cost: FrameCost) => void) | undefined;
  let hearRecord: (news: RecordNews) => void = () => undefined;
  const frozen = createStore<Frozen<SentDrivers> | undefined>(() => undefined);
  const drawn = createStore<string | undefined>(() => undefined);
  let sent: SentDrivers = {
    offsets: {},
    live: { values: {}, offsets: {}, visible: {}, switches: {}, colors: {} },
  };

  const toRecord = (news: RecordNews) => {
    hearRecord(news);
  };
  const hearers: Hearers = {
    still(data) {
      stills.answer(data.request, data.picture);
    },
    cost(data) {
      measuring?.(data.cost);
    },
    drawn(data) {
      drawn.setState(data.key, true);
    },
    'shaders-checked'(data) {
      checks.answer(data.request, data.logs);
    },
    'shaders-unproven'(data) {
      unproven = data.keys;
      hearUnproven?.(unproven);
    },
    shader(data) {
      shaders.setState(
        { ...shaders.getState(), [data.sourceId]: data.state },
        true,
      );
    },
    status(data) {
      status = data.status;
      for (const listener of listeners) listener(status);
    },
    'record-started': toRecord,
    'record-refused': toRecord,
    'record-data': toRecord,
    'record-ended': toRecord,
  };
  worker.addEventListener('message', ({ data }) => {
    hearWith(hearers, data);
  });

  return {
    attach: canvasAttacher(worker, forgetsDrawn(drawn)),
    scenes(snapshots, preview, held) {
      worker.postMessage({
        type: 'scenes',
        snapshots,
        preview,
        ...(held !== undefined && { held }),
      });
      frozen.setState(
        nextFreeze(frozen.getState(), held, () => sent),
        true,
      );
    },
    outputs(outputs) {
      worker.postMessage({ type: 'outputs', outputs });
    },
    stage(surfaces) {
      worker.postMessage({ type: 'stage', surfaces });
    },
    frame(sourceId, frame, slot = 0) {
      worker.postMessage({ type: 'frame', sourceId, slot, frame }, [frame]);
    },
    clear(sourceId, slot) {
      worker.postMessage(
        slot === undefined
          ? { type: 'clear', sourceId }
          : { type: 'clear', sourceId, slot },
      );
    },
    mix(sourceId, mix) {
      worker.postMessage({ type: 'mix', sourceId, mix });
    },
    resetHistory(reset) {
      worker.postMessage({ type: 'reset-history', reset });
    },
    beat(beat) {
      worker.postMessage({ type: 'beat', beat });
    },
    table(file, table) {
      worker.postMessage({ type: 'table', file, table });
    },
    fades(progress) {
      worker.postMessage({ type: 'fades', progress });
    },
    quality(quality) {
      worker.postMessage({ type: 'quality', quality });
    },
    frameRate(rate) {
      worker.postMessage({ type: 'frame-rate', rate });
    },
    showMask(owner) {
      worker.postMessage({ type: 'show-mask', owner });
    },
    live(live) {
      sent = { ...sent, live };
      worker.postMessage({ type: 'live', live });
    },
    timeline(values) {
      sent = { ...sent, timeline: values };
      worker.postMessage({ type: 'timeline', values });
    },
    offsets(offsets) {
      sent = { ...sent, offsets };
      worker.postMessage({ type: 'offsets', offsets });
    },
    drivers: () => sent,
    frozen,
    still: (key, width, options) =>
      stills.ask((request) => {
        worker.postMessage({
          type: 'still',
          request,
          key,
          width,
          ...(options?.exact === true && { exact: true }),
        });
      }),
    shaderStill: (sourceId, width) =>
      stills.ask((request) => {
        worker.postMessage({ type: 'shader-still', request, sourceId, width });
      }),
    checkShaders: (fragments) =>
      checks.ask((request) => {
        worker.postMessage({ type: 'check-shaders', request, fragments });
      }),
    shaders,
    drawn,
    shaderGate: {
      setUnprovenListener(listener) {
        hearUnproven = listener;
        listener(unproven);
      },
      allow(keys) {
        worker.postMessage({ type: 'shaders-allowed', keys });
      },
      hold(held) {
        worker.postMessage({ type: 'shaders-held', held });
      },
    },
    record: {
      start(destinationId, hear) {
        hearRecord = hear;
        worker.postMessage({ type: 'record', destinationId });
      },
      stop() {
        worker.postMessage({ type: 'record-stop' });
      },
    },
    measure(listener) {
      const on = listener !== undefined;
      if (on !== (measuring !== undefined)) {
        worker.postMessage({ type: 'measure', on });
      }
      measuring = listener;
    },
    onStatus(listener) {
      listeners.add(listener);
      listener(status);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
