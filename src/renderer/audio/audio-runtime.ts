import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AudioApi, AudioPairing } from '../../domain/bridge';
import type { AudioInput, AudioInputId } from '../../domain/definitions/audio';
import type { ProjectStore } from '../../domain/project-store';
import { toUnit, type WorkletFrame } from './analysis';

export type InputProblem =
  'permission' | 'unavailable' | 'disconnected' | 'unsupported';

export type InputState =
  | { state: 'unpaired' }
  | { state: 'stopped' }
  | { state: 'starting' }
  | { state: 'capturing'; label: string }
  | { state: 'failed'; problem: InputProblem };

export type InputStates = Readonly<Record<string, InputState>>;

export interface InputFrame {
  time: number;
  level: number;
  low: number;
  mid: number;
  high: number;
  flux: number;
}

export interface Capture {
  setGain(db: number): void;
  stop(): void;
}

export type Capturer = (
  pairing: AudioPairing,
  gainDb: number,
  sink: {
    frame(frame: WorkletFrame): void;
    ended(): void;
  },
) => Promise<Capture & { label: string }>;

export interface AudioRuntime {
  states: Pick<
    StoreApi<InputStates>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  pairing(id: AudioInputId): Promise<AudioPairing | undefined>;
  pair(id: AudioInputId, pairing: AudioPairing): Promise<void>;
  startAll(): Promise<void>;
  stopAll(): void;
  start(id: AudioInputId): Promise<void>;
  stop(id: AudioInputId): void;
  onFrame(listener: (id: AudioInputId, frame: InputFrame) => void): () => void;
  dispose(): void;
}

export function isListening(state: InputState | undefined): boolean {
  return state?.state === 'capturing' || state?.state === 'starting';
}

export function anyCapturing(
  states: Record<string, InputState | undefined>,
): boolean {
  return Object.values(states).some(isListening);
}

export function problemOf(error: unknown): InputProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'permission';
  }
  if (name === 'NotSupportedError') return 'unsupported';
  return 'unavailable';
}

export function createClockMap(drift = 0.01) {
  let offset: number | undefined;
  return (contextTime: number, arrived: number): number => {
    const seen = arrived - contextTime * 1000;
    offset = offset === undefined ? seen : Math.min(seen, offset + drift);
    return contextTime * 1000 + offset;
  };
}

export function inputFrame(frame: WorkletFrame, time: number): InputFrame {
  return {
    time,
    level: toUnit(frame.level),
    low: toUnit(frame.low),
    mid: toUnit(frame.mid),
    high: toUnit(frame.high),
    flux: frame.flux,
  };
}

export function inputChanges(
  was: readonly AudioInput[],
  is: readonly AudioInput[],
): { gains: { id: string; gain: number }[]; deleted: string[] } {
  const gains = is.flatMap((input) => {
    const before = was.find((entry) => entry.id === input.id);
    return before && before.gain !== input.gain
      ? [{ id: input.id, gain: input.gain }]
      : [];
  });
  const deleted = was
    .filter((input) => !is.some((entry) => entry.id === input.id))
    .map((input) => input.id);
  return { gains, deleted };
}

export async function openCapture(
  capture: Capturer,
  pairing: AudioPairing,
  gain: number,
  sink: {
    now: () => number;
    frame(frame: InputFrame): void;
    ended(): void;
  },
): Promise<(Capture & { label: string }) | { problem: InputProblem }> {
  const toTime = createClockMap();
  try {
    return await capture(pairing, gain, {
      frame(frame) {
        sink.frame(inputFrame(frame, toTime(frame.time, sink.now())));
      },
      ended() {
        sink.ended();
      },
    });
  } catch (error) {
    return { problem: problemOf(error) };
  }
}

export function createPairingCache(api: AudioApi) {
  const known = new Map<string, AudioPairing | undefined>();
  return {
    get: (id: string) => known.get(id),
    async lookUp(ids: readonly string[]): Promise<string[]> {
      const unknown = ids.filter((id) => !known.has(id));
      if (unknown.length === 0) return [];
      const answer = await api.audioPairings(unknown);
      for (const id of unknown) known.set(id, answer[id]);
      return unknown;
    },
    async pair(id: string, pairing: AudioPairing) {
      await api.pairAudio(id, pairing);
      known.set(id, pairing);
    },
  };
}

function landed(
  opened: Awaited<ReturnType<typeof openCapture>>,
  start: {
    id: string;
    canceled: boolean;
    closed: boolean;
    setState: (id: string, state: InputState) => void;
    running: Map<string, Capture>;
  },
): void {
  const { id, canceled, closed, setState, running } = start;
  if ('problem' in opened) {
    if (!canceled) setState(id, { state: 'failed', problem: opened.problem });
  } else if (closed || canceled) {
    opened.stop();
  } else {
    running.set(id, opened);
    setState(id, { state: 'capturing', label: opened.label });
  }
}

function createCaptureTable(options: {
  capture: Capturer;
  now: () => number;
  setState: (id: string, state: InputState) => void;
}) {
  const { capture, now, setState } = options;
  const running = new Map<string, Capture>();
  const starting = new Map<string, symbol>();
  const listeners = new Set<(id: AudioInputId, frame: InputFrame) => void>();
  let closed = false;
  return {
    has: (id: string) => running.has(id) || starting.has(id),
    ids: () => [...running.keys()],
    setGain(id: string, gain: number) {
      running.get(id)?.setGain(gain);
    },
    async start(id: AudioInputId, pairing: AudioPairing, gain: number) {
      const token = Symbol(id);
      starting.set(id, token);
      setState(id, { state: 'starting' });
      const opened = await openCapture(capture, pairing, gain, {
        now,
        frame(out) {
          for (const listener of listeners) listener(id, out);
        },
        ended() {
          running.delete(id);
          setState(id, { state: 'failed', problem: 'disconnected' });
        },
      });
      const canceled = starting.get(id) !== token;
      if (!canceled) starting.delete(id);
      landed(opened, { id, canceled, closed, setState, running });
    },
    stop(id: string) {
      starting.delete(id);
      running.get(id)?.stop();
      running.delete(id);
    },
    async startAll(
      inputs: readonly { id: AudioInputId; gain: number }[],
      pairingOf: (id: string) => AudioPairing | undefined,
    ) {
      await Promise.all(
        inputs.map(async ({ id, gain }) => {
          const pairing = pairingOf(id);
          if (pairing && !this.has(id)) await this.start(id, pairing, gain);
        }),
      );
    },
    listen(listener: (id: AudioInputId, frame: InputFrame) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      closed = true;
      for (const capture of running.values()) capture.stop();
      running.clear();
      listeners.clear();
    },
  };
}

export function createAudioRuntime(options: {
  store: ProjectStore;
  api: AudioApi;
  capture: Capturer;
  now?: () => number;
}): AudioRuntime {
  const { store, api, capture, now = () => performance.now() } = options;
  const states = createStore<InputStates>(() => ({}));
  const pairings = createPairingCache(api);
  let disposed = false;
  const inputs = () => store.getState().project.audioInputs;
  const setState = (id: string, state: InputState) => {
    if (!disposed) states.setState({ [id]: state });
  };
  const table = createCaptureTable({ capture, now, setState });
  const resting = (id: string): InputState => ({
    state: pairings.get(id) ? 'stopped' : 'unpaired',
  });

  async function refreshPairings() {
    const found = await pairings.lookUp(inputs().map((input) => input.id));
    for (const id of found) setState(id, resting(id));
  }

  const stop = (id: string) => {
    table.stop(id);
    setState(id, resting(id));
  };

  const stopOpen = (id: string) => {
    if (table.has(id)) stop(id);
  };

  void refreshPairings();
  const unsubscribe = store.subscribe((next, previous) => {
    const was = previous.project.audioInputs;
    const is = next.project.audioInputs;
    if (was === is) return;
    const changes = inputChanges(was, is);
    for (const { id, gain } of changes.gains) table.setGain(id, gain);
    for (const id of changes.deleted) stopOpen(id);
    void refreshPairings();
  });

  return {
    states,
    async pairing(id) {
      await refreshPairings();
      return pairings.get(id);
    },
    async pair(id, pairing) {
      await pairings.pair(id, pairing);
      stop(id);
    },
    async startAll() {
      await refreshPairings();
      await table.startAll(inputs(), pairings.get);
    },
    stopAll() {
      for (const id of table.ids()) stop(id);
    },
    async start(id) {
      await refreshPairings();
      await table.startAll(
        inputs().filter((input) => input.id === id),
        pairings.get,
      );
    },
    stop: stopOpen,
    onFrame: (listener) => table.listen(listener),
    dispose() {
      disposed = true;
      unsubscribe();
      table.close();
    },
  };
}
