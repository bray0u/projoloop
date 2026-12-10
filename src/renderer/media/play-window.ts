export interface VideoTiming {
  speed: number;
  startFrom: number;
  endAt: number;
}

export const WHOLE_FILE: VideoTiming = { speed: 1, startFrom: 0, endAt: 1 };

export const SHORTEST = 1 / 30;

export interface PlayWindow {
  start: number;
  end: number;
  whole: boolean;
}

export function playWindow(timing: VideoTiming, duration: number): PlayWindow {
  const whole = timing.startFrom <= 0 && timing.endAt >= 1;
  if (!Number.isFinite(duration) || duration <= 0) {
    return { start: 0, end: Number.POSITIVE_INFINITY, whole: true };
  }
  const start = Math.min(timing.startFrom * duration, duration - SHORTEST);
  const end = Math.max(timing.endAt * duration, start + SHORTEST);
  return { start: Math.max(0, start), end: Math.min(duration, end), whole };
}

export function atFrame(
  time: number,
  window: PlayWindow,
): 'end' | 'start' | undefined {
  if (window.whole) return undefined;
  if (time >= window.end - SHORTEST / 2) return 'end';
  if (time < window.start - SHORTEST) return 'start';
  return undefined;
}
