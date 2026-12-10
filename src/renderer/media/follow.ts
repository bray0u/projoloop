export const STEP_MS = 100;
export const MAX_NUDGE = 0.05;
export const SEEK_PAST_SECONDS = 0.25;
export const SEEK_LEAD_SECONDS = 0.017;
export const SETTLE_MS = 500;
export const REST_SLACK_SECONDS = 0.02;
export const END_MARGIN_SECONDS = 0.05;

export interface Leader {
  timeSeconds: number;
  playing: boolean;
  ended: boolean;
  endSeconds: number;
  repeat: boolean;
  startSeconds?: number;
  speed?: number;
}

export type Aim =
  | { kind: 'play'; at: number }
  | { kind: 'rest'; at: number }
  | { kind: 'end' }
  | { kind: 'run' };

const within = (x: number, duration: number): number =>
  ((x % duration) + duration) % duration;

const inWindow = (x: number, start: number, end: number): number =>
  start + within(x - start, end - start);

export function aim(leader: Leader, offset: number): Aim {
  const { endSeconds, startSeconds = 0 } = leader;
  if (
    !Number.isFinite(endSeconds) ||
    endSeconds <= startSeconds ||
    leader.ended
  ) {
    return { kind: 'run' };
  }
  const kind = leader.playing ? 'play' : 'rest';
  const raw = leader.timeSeconds + offset;
  if (leader.repeat) {
    return { kind, at: inWindow(raw, startSeconds, endSeconds) };
  }
  if (raw < startSeconds) return { kind: 'rest', at: startSeconds };
  if (raw >= endSeconds) return { kind: 'end' };
  return { kind, at: raw };
}

export function distance(
  here: number,
  target: number,
  duration: number,
  repeat: boolean,
): number {
  const straight = here - target;
  if (!repeat) return straight;
  return within(straight + duration / 2, duration) - duration / 2;
}

export function correction(
  error: number,
  speed = 1,
): { kind: 'seek' } | { kind: 'rate'; rate: number } {
  if (Math.abs(error) > SEEK_PAST_SECONDS) return { kind: 'seek' };
  const nudge = Math.min(MAX_NUDGE, Math.max(-MAX_NUDGE, -error * 0.5));
  return { kind: 'rate', rate: speed * (1 + nudge) };
}

export function landing(
  target: number,
  duration: number,
  repeat: boolean,
  start = 0,
): number {
  const ahead = target + SEEK_LEAD_SECONDS;
  return repeat ? inWindow(ahead, start, duration) : Math.min(ahead, duration);
}

export interface Follower {
  time: number | undefined;
  resting: number;
  paused: boolean;
  ended: boolean;
  settling: boolean;
}

export type Step =
  | { kind: 'none' }
  | { kind: 'rate'; rate: number }
  | { kind: 'rest'; at: number | undefined }
  | { kind: 'jump'; to: number; play: boolean };

function held(at: number, leader: Leader, self: Follower): Step {
  const { endSeconds, repeat, startSeconds = 0 } = leader;
  const to = landing(at, endSeconds, repeat, startSeconds);
  if (self.ended || self.paused) return { kind: 'jump', to, play: true };
  if (self.time === undefined || self.settling) return { kind: 'none' };
  const fix = correction(
    distance(self.time, at, endSeconds - startSeconds, repeat),
    leader.speed,
  );
  return fix.kind === 'seek' ? { kind: 'jump', to, play: false } : fix;
}

export function step(leader: Leader, offset: number, self: Follower): Step {
  const want = aim(leader, offset);
  switch (want.kind) {
    case 'run':
      return { kind: 'rate', rate: leader.speed ?? 1 };
    case 'end':
      return self.ended ||
        self.resting >= leader.endSeconds - 2 * END_MARGIN_SECONDS
        ? { kind: 'none' }
        : {
            kind: 'jump',
            to: leader.endSeconds - END_MARGIN_SECONDS,
            play: true,
          };
    case 'rest': {
      const off = Math.abs(self.resting - want.at) > REST_SLACK_SECONDS;
      return { kind: 'rest', at: off ? want.at : undefined };
    }
    case 'play':
      return held(want.at, leader, self);
  }
}

export interface Shown {
  presented: number;
  mediaTime: number;
}

export interface RateCount {
  frames: number;
  seconds: number;
}

export function counted(
  count: RateCount,
  before: Shown | undefined,
  now: Shown,
): RateCount {
  if (!before) return count;
  const frames = now.presented - before.presented;
  const seconds = now.mediaTime - before.mediaTime;
  if (frames <= 0 || seconds <= 0 || seconds > 0.5) return count;
  return { frames: count.frames + frames, seconds: count.seconds + seconds };
}

export const ASSUMED_RATE = 30;

export function frameRate(count: RateCount): number {
  return count.frames >= 5 ? count.frames / count.seconds : ASSUMED_RATE;
}
