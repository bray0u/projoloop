import { createStore, type StoreApi } from 'zustand/vanilla';
import { setManualBpm } from '../../domain/audio-edits';
import {
  BPM_RANGE,
  type AudioInputId,
  type BeatClockSettings,
  type BeatSource,
} from '../../domain/definitions/audio';
import type { LinkReading } from '../../domain/link';
import type { ProjectStore } from '../../domain/project-store';
import {
  TAP_GAP,
  addTap,
  beatPosition,
  followed,
  savedBpm,
  tappedTempo,
  withDownbeat,
  withTaps,
  withTempo,
  type Clock,
  type DetectedBeat,
} from './beat-clock';
import {
  afterClockMessage,
  firstMidiFollow,
  tempoSteady,
  silentNow,
  type ClockMessage,
} from './midi-clock';
import { afterLinkReading, firstLinkFollow } from './link-follow';

export {
  followed,
  MAX_PULL,
  PHASE_PULL,
  type DetectedBeat,
} from './beat-clock';

export type ClockHealth =
  | 'manual'
  | 'listening'
  | 'locked'
  | 'holding'
  | 'clock'
  | 'no-clock'
  | 'link'
  | 'no-link'
  | 'link-off';

const START_HEALTH: Record<BeatSource, ClockHealth> = {
  manual: 'manual',
  audio: 'listening',
  midi: 'no-clock',
  link: 'no-link',
};

export interface ClockStatus {
  bpm: number;
  source: BeatSource;
  health: ClockHealth;
  confidence: number | null;
  apps: number | null;
  steady: boolean;
}

export const CONFIDENCE_SMOOTHING = 1000;

export function smoothedConfidence(
  previous: number,
  value: number,
  elapsed: number,
): number {
  const share = 1 - Math.exp(-elapsed / CONFIDENCE_SMOOTHING);
  return previous + (value - previous) * share;
}

const startConfidence = (source: BeatSource) => (source === 'audio' ? 0 : null);

export function createConfidence(source: BeatSource, time: number) {
  let value = startConfidence(source);
  let at = time;
  return {
    get: () => value,
    restart(next: BeatSource, now: number) {
      value = startConfidence(next);
      at = now;
    },
    hear(heard: number, now: number) {
      value = smoothedConfidence(value ?? 0, heard, Math.max(0, now - at));
      at = now;
    },
  };
}

const startApps = (source: BeatSource) => (source === 'link' ? 0 : null);

export function firstStatus(
  settings: BeatClockSettings,
  bpm: number,
): ClockStatus {
  return {
    bpm,
    source: settings.source,
    health: START_HEALTH[settings.source],
    confidence: startConfidence(settings.source),
    apps: startApps(settings.source),
    steady: false,
  };
}

export function listenedInput(
  settings: Pick<BeatClockSettings, 'source' | 'input'>,
): AudioInputId | null {
  return settings.source === 'audio' ? settings.input : null;
}

export interface ClockRuntime {
  status: Pick<
    StoreApi<ClockStatus>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  position(now: number): number;
  timing(): Clock;
  tap(now: number): void;
  midi(message: ClockMessage, time: number): void;
  checkMidi(now: number): void;
  link(reading: LinkReading | null, time: number): void;
  follow(
    detected: DetectedBeat | undefined,
    now: number,
    confidence: number,
  ): void;
  dispose(): void;
}

export function afterDetection(
  clock: Clock,
  shown: Pick<ClockStatus, 'health' | 'bpm'>,
  detected: DetectedBeat | undefined,
  time: number,
): { clock: Clock; health: ClockHealth; bpm: number } | undefined {
  if (detected) {
    return {
      clock: followed(clock, detected, time, shown.health === 'locked'),
      health: 'locked',
      bpm: detected.bpm,
    };
  }
  if (shown.health !== 'locked') return undefined;
  return {
    clock: withTempo(clock, shown.bpm, time),
    health: 'holding',
    bpm: shown.bpm,
  };
}

export function tappedToSave(
  bpm: number,
  saved: Pick<BeatClockSettings, 'source' | 'bpm'>,
): number | undefined {
  const rounded = savedBpm(bpm, BPM_RANGE);
  return saved.source === 'manual' && rounded !== saved.bpm
    ? rounded
    : undefined;
}

export function settledOnSaved(
  clock: Clock,
  saved: Pick<BeatClockSettings, 'source' | 'bpm'>,
  time: number,
): Clock {
  return saved.source === 'manual' && clock.bpm !== saved.bpm
    ? withTempo(clock, saved.bpm, time)
    : clock;
}

export function afterTap(
  clock: Clock,
  taps: readonly number[],
  time: number,
  source: BeatSource,
  linkLeads = false,
): { clock: Clock; taps: number[]; tempo: boolean } {
  if (linkLeads) return { clock, taps: [], tempo: false };
  if (source !== 'manual') {
    return { clock: withDownbeat(clock, time), taps: [], tempo: false };
  }
  const next = addTap(taps, time);
  const tapped = tappedTempo(next);
  return tapped
    ? { clock: withTaps(clock, tapped), taps: next, tempo: true }
    : { clock, taps: next, tempo: false };
}

export function afterSettings(
  clock: Clock,
  was: BeatClockSettings,
  is: BeatClockSettings,
  time: number,
): { clock: Clock; health: ClockHealth | undefined } {
  const tempo =
    is.source === 'manual' && is.bpm !== clock.bpm
      ? withTempo(clock, is.bpm, time)
      : clock;
  if (is.source === was.source) return { clock: tempo, health: undefined };
  return { clock: tempo, health: START_HEALTH[is.source] };
}

export interface ClockSettings {
  get(): BeatClockSettings;
  subscribe(
    listener: (is: BeatClockSettings, was: BeatClockSettings) => void,
  ): () => void;
}

export function savedSettings(store: ProjectStore): ClockSettings {
  return {
    get: () => store.getState().project.beatClock,
    subscribe: (listener) =>
      store.subscribe((next, previous) => {
        const is = next.project.beatClock;
        const was = previous.project.beatClock;
        if (is !== was) listener(is, was);
      }),
  };
}

export function tapSaver(save: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    timer = undefined;
    save();
  };
  return {
    wait() {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(run, TAP_GAP);
    },
    settle() {
      if (timer === undefined) return;
      clearTimeout(timer);
      run();
    },
  };
}

function midiFollow(options: {
  source: () => BeatSource;
  clock: () => Clock;
  setClock: (clock: Clock) => void;
  show: (health: ClockHealth, bpm?: number, steady?: boolean) => void;
}) {
  let state = firstMidiFollow(options.clock());
  return {
    restart() {
      state = firstMidiFollow(options.clock());
    },
    message(message: ClockMessage, time: number) {
      if (options.source() !== 'midi') return;
      const was = state;
      const clock = options.clock();
      state = afterClockMessage({ ...state, clock }, message, time);
      const steady = tempoSteady(state);
      if (
        state.clock === clock &&
        state.receiving === was.receiving &&
        steady === tempoSteady(was)
      ) {
        return;
      }
      options.setClock(state.clock);
      options.show(state.receiving ? 'clock' : 'no-clock', state.bpm, steady);
    },
    check(time: number) {
      if (options.source() !== 'midi') return;
      const was = state;
      state = silentNow(state, time);
      if (state !== was) options.show('no-clock');
    },
  };
}

export function nextStatus(
  shown: ClockStatus,
  change: Pick<ClockStatus, 'source' | 'confidence'> & {
    health: ClockHealth | undefined;
    bpm: number | undefined;
    apps: number | null | undefined;
    steady: boolean | undefined;
  },
): ClockStatus {
  const health = change.health ?? shown.health;
  return {
    bpm: change.bpm ?? shown.bpm,
    source: change.source,
    health,
    confidence: change.confidence,
    apps: change.apps === undefined ? shown.apps : change.apps,
    steady: health === 'clock' && (change.steady ?? shown.steady),
  };
}

function linkHealth(state: { apps: number; available: boolean }): ClockHealth {
  if (!state.available) return 'link-off';
  return state.apps > 0 ? 'link' : 'no-link';
}

function linkFollow(options: {
  source: () => BeatSource;
  clock: () => Clock;
  setClock: (clock: Clock) => void;
  show: (health: ClockHealth, bpm: number, apps: number) => void;
}) {
  let state = firstLinkFollow(options.clock());
  return {
    restart() {
      state = firstLinkFollow(options.clock());
    },
    leads: () => options.source() === 'link' && state.locked,
    reading(reading: LinkReading | null, time: number) {
      if (options.source() !== 'link') return;
      const was = state;
      state = afterLinkReading(
        { ...state, clock: options.clock() },
        reading,
        time,
      );
      options.setClock(state.clock);
      if (
        state.bpm === was.bpm &&
        state.apps === was.apps &&
        state.available === was.available
      ) {
        return;
      }
      options.show(linkHealth(state), state.bpm, state.apps);
    },
  };
}

export function createClock(options: {
  settings: ClockSettings;
  save: (bpm: number) => void;
  now?: (() => number) | undefined;
}): ClockRuntime {
  const { settings: source, save, now = () => performance.now() } = options;
  const settings = () => source.get();
  let clock: Clock = { bpm: settings().bpm, anchor: now() };
  let taps: number[] = [];
  const confidence = createConfidence(settings().source, now());
  const midi = midiFollow({
    source: () => settings().source,
    clock: () => clock,
    setClock: (next) => {
      clock = next;
    },
    show: (health, bpm, steady) => {
      show(health, bpm, undefined, steady);
    },
  });
  const link = linkFollow({
    source: () => settings().source,
    clock: () => clock,
    setClock: (next) => {
      clock = next;
    },
    show: (health, bpm, apps) => {
      show(health, bpm, apps);
    },
  });
  const status = createStore<ClockStatus>(() =>
    firstStatus(settings(), clock.bpm),
  );

  function show(
    health?: ClockHealth,
    bpm?: number,
    apps?: number | null,
    steady?: boolean,
  ) {
    status.setState(
      nextStatus(status.getState(), {
        source: settings().source,
        confidence: confidence.get(),
        health,
        bpm,
        apps,
        steady,
      }),
    );
  }

  const tapped = tapSaver(() => {
    const saved = settings();
    const bpm = tappedToSave(clock.bpm, saved);
    if (bpm !== undefined) {
      save(bpm);
      return;
    }
    const settled = settledOnSaved(clock, saved, now());
    if (settled === clock) return;
    clock = settled;
    show(undefined, clock.bpm);
  });

  const unsubscribe = source.subscribe((is, was) => {
    const change = afterSettings(clock, was, is, now());
    clock = change.clock;
    if (!change.health) {
      show(undefined, clock.bpm);
      return;
    }
    confidence.restart(is.source, now());
    midi.restart();
    link.restart();
    show(change.health, clock.bpm, startApps(is.source));
  });

  return {
    status,
    position: (time) => beatPosition(clock, time),
    timing: () => clock,
    tap(time) {
      const after = afterTap(
        clock,
        taps,
        time,
        settings().source,
        link.leads(),
      );
      clock = after.clock;
      taps = after.taps;
      if (!after.tempo) return;
      show(undefined, clock.bpm);
      tapped.wait();
    },
    midi: (message, time) => {
      midi.message(message, time);
    },
    checkMidi: (time) => {
      midi.check(time);
    },
    link: (reading, time) => {
      link.reading(reading, time);
    },
    follow(detected, time, value) {
      if (settings().source !== 'audio') return;
      confidence.hear(value, time);
      const after = afterDetection(clock, status.getState(), detected, time);
      if (after) clock = after.clock;
      show(after?.health, after?.bpm);
    },
    dispose() {
      unsubscribe();
      tapped.settle();
    },
  };
}

export function createBeatClock(options: {
  store: ProjectStore;
  now?: () => number;
}): ClockRuntime {
  const { store, now } = options;
  return createClock({
    settings: savedSettings(store),
    now,
    save: (bpm) => {
      store.commit(setManualBpm(bpm, true));
    },
  });
}
