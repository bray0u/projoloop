import type { AudioRuntime } from './audio-runtime';
import {
  DETECT_WINDOW_MS,
  createQualifier,
  estimateBeat,
  type BeatEstimate,
} from './beat-detect';
import {
  listenedInput,
  type ClockRuntime,
  type ClockSettings,
  type DetectedBeat,
} from './clock-runtime';

export const DETECT_EVERY_MS = 250;
export const SILENT_AFTER_MS = 1000;

export function firstKept(times: readonly number[], oldest: number): number {
  const index = times.findIndex((time) => time >= oldest);
  return index < 0 ? times.length : index;
}

export function heardBeat(
  strength: readonly number[],
  times: readonly number[],
  time: number,
): BeatEstimate | undefined {
  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined || times.length < 2) {
    return undefined;
  }
  if (time - last >= SILENT_AFTER_MS) return undefined;
  const step = (last - first) / (times.length - 1);
  return estimateBeat(strength, step, last);
}

export function trustedBeat(
  estimate: BeatEstimate | undefined,
  verdict: { trusted: number | undefined; confident: boolean },
): DetectedBeat | undefined {
  if (!estimate || !verdict.confident || verdict.trusted === undefined) {
    return undefined;
  }
  return { bpm: verdict.trusted, beat: estimate.beat };
}

export function createBeatFollower(options: {
  settings: ClockSettings;
  audio: Pick<AudioRuntime, 'onFrame'>;
  clock: Pick<ClockRuntime, 'follow'>;
  now?: (() => number) | undefined;
  every?: ((run: () => void) => () => void) | undefined;
}) {
  const {
    settings,
    audio,
    clock,
    now = () => performance.now(),
    every = (run) => {
      const timer = setInterval(run, DETECT_EVERY_MS);
      return () => {
        clearInterval(timer);
      };
    },
  } = options;
  let strength: number[] = [];
  let times: number[] = [];
  let qualify = createQualifier();
  const listening = () => listenedInput(settings.get());

  function reset() {
    strength = [];
    times = [];
    qualify = createQualifier();
  }

  const stopFrames = audio.onFrame((id, frame) => {
    if (id !== listening()) return;
    const last = times.at(-1);
    if (last !== undefined && frame.time - last >= SILENT_AFTER_MS) {
      strength = [];
      times = [];
    }
    strength.push(frame.flux);
    times.push(frame.time);
    const keep = firstKept(times, frame.time - DETECT_WINDOW_MS);
    strength = strength.slice(keep);
    times = times.slice(keep);
  });

  function detect() {
    if (listening() === null) return;
    const time = now();
    const estimate = heardBeat(strength, times, time);
    const verdict = qualify(estimate, time);
    clock.follow(
      trustedBeat(estimate, verdict),
      time,
      estimate?.confidence ?? 0,
    );
  }

  const stopTimer = every(detect);
  const unsubscribe = settings.subscribe((is, was) => {
    if (was.source !== is.source || was.input !== is.input) reset();
  });

  return {
    detect,
    dispose() {
      stopFrames();
      stopTimer();
      unsubscribe();
    },
  };
}
