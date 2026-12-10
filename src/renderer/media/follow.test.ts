import { describe, expect, it } from 'vitest';
import {
  aim,
  ASSUMED_RATE,
  correction,
  counted,
  distance,
  END_MARGIN_SECONDS,
  frameRate,
  landing,
  MAX_NUDGE,
  REST_SLACK_SECONDS,
  SEEK_LEAD_SECONDS,
  SEEK_PAST_SECONDS,
  step,
  type Follower,
  type Leader,
} from './follow';

const leader = (over: Partial<Leader> = {}): Leader => ({
  timeSeconds: 10,
  playing: true,
  ended: false,
  endSeconds: 60,
  repeat: true,
  ...over,
});

describe('aim', () => {
  it('plays at the leader’s place plus the offset', () => {
    expect(aim(leader(), 2)).toEqual({ kind: 'play', at: 12 });
    expect(aim(leader(), -3)).toEqual({ kind: 'play', at: 7 });
    expect(aim(leader(), 0)).toEqual({ kind: 'play', at: 10 });
  });

  it('rests at that place while the leader is paused', () => {
    expect(aim(leader({ playing: false }), 2)).toEqual({
      kind: 'rest',
      at: 12,
    });
  });

  it('wraps around a repeating file, both ways', () => {
    expect(aim(leader({ timeSeconds: 59 }), 2)).toEqual({
      kind: 'play',
      at: 1,
    });
    expect(aim(leader({ timeSeconds: 1 }), -2)).toEqual({
      kind: 'play',
      at: 59,
    });
    expect(aim(leader({ timeSeconds: 0 }), 60)).toEqual({
      kind: 'play',
      at: 0,
    });
    expect(aim(leader({ timeSeconds: 5 }), -125)).toEqual({
      kind: 'play',
      at: 0,
    });
  });

  it('without Repeat: rests on the first frame before the start', () => {
    expect(aim(leader({ repeat: false, timeSeconds: 1 }), -2)).toEqual({
      kind: 'rest',
      at: 0,
    });
    expect(aim(leader({ repeat: false, timeSeconds: 2 }), -2)).toEqual({
      kind: 'play',
      at: 0,
    });
  });

  it('without Repeat: goes to its end past the file’s length', () => {
    expect(aim(leader({ repeat: false, timeSeconds: 59 }), 2)).toEqual({
      kind: 'end',
    });
    expect(aim(leader({ repeat: false, timeSeconds: 58 }), 2)).toEqual({
      kind: 'end',
    });
    expect(aim(leader({ repeat: false, timeSeconds: 57 }), 2)).toEqual({
      kind: 'play',
      at: 59,
    });
  });

  it('runs on its own once the leader has ended', () => {
    expect(aim(leader({ repeat: false, ended: true }), -5)).toEqual({
      kind: 'run',
    });
  });

  it('runs on its own on a file with no known length', () => {
    for (const endSeconds of [Infinity, NaN, 0, -1]) {
      expect(aim(leader({ endSeconds }), 2)).toEqual({ kind: 'run' });
    }
  });
});

describe('distance', () => {
  it('is how far past the target, negative behind', () => {
    expect(distance(12.5, 12, 60, false)).toBe(0.5);
    expect(distance(11, 12, 60, false)).toBe(-1);
  });

  it('takes the short way around a repeating file', () => {
    expect(distance(0.5, 59.5, 60, true)).toBeCloseTo(1);
    expect(distance(59.5, 0.5, 60, true)).toBeCloseTo(-1);
    expect(distance(12.5, 12, 60, true)).toBeCloseTo(0.5);
    expect(distance(0.5, 59.5, 60, false)).toBe(-59);
  });
});

describe('correction', () => {
  it('slows down when ahead and speeds up when behind, by half the distance', () => {
    expect(correction(0)).toEqual({ kind: 'rate', rate: 1 });
    expect(correction(0.04)).toEqual({ kind: 'rate', rate: 0.98 });
    expect(correction(-0.04)).toEqual({ kind: 'rate', rate: 1.02 });
  });

  it('never changes the speed by more than 5 %', () => {
    expect(correction(0.2)).toEqual({ kind: 'rate', rate: 1 - MAX_NUDGE });
    expect(correction(-0.2)).toEqual({ kind: 'rate', rate: 1 + MAX_NUDGE });
  });

  it('jumps past a quarter of a second, either way', () => {
    expect(correction(SEEK_PAST_SECONDS)).toEqual({
      kind: 'rate',
      rate: 1 - MAX_NUDGE,
    });
    expect(correction(SEEK_PAST_SECONDS + 0.001)).toEqual({ kind: 'seek' });
    expect(correction(-SEEK_PAST_SECONDS - 0.001)).toEqual({ kind: 'seek' });
  });
});

describe('landing', () => {
  it('is a little ahead of the target', () => {
    expect(landing(12, 60, true)).toBeCloseTo(12 + SEEK_LEAD_SECONDS);
    expect(landing(12, 60, false)).toBeCloseTo(12 + SEEK_LEAD_SECONDS);
  });

  it('stays inside the file: wraps with Repeat, stops at the end without', () => {
    expect(landing(59.99, 60, true)).toBeCloseTo(SEEK_LEAD_SECONDS - 0.01);
    expect(landing(59.99, 60, false)).toBe(60);
  });
});

describe('a file’s own rate', () => {
  const none = { frames: 0, seconds: 0 };

  it('is assumed until five frames were counted', () => {
    expect(frameRate(none)).toBe(ASSUMED_RATE);
    expect(frameRate({ frames: 4, seconds: 0.08 })).toBe(ASSUMED_RATE);
    expect(frameRate({ frames: 5, seconds: 0.1 })).toBe(50);
  });

  it('counts the frames shown and the media time between two frames', () => {
    const first = { presented: 10, mediaTime: 1 };
    expect(counted(none, undefined, first)).toBe(none);
    expect(counted(none, first, { presented: 12, mediaTime: 1.08 })).toEqual({
      frames: 2,
      seconds: expect.closeTo(0.08) as number,
    });
    expect(
      counted({ frames: 3, seconds: 0.1 }, first, {
        presented: 11,
        mediaTime: 1.04,
      }),
    ).toEqual({ frames: 4, seconds: expect.closeTo(0.14) as number });
  });

  it('learns nothing from a loop, a jump, or a video that started over', () => {
    const count = { frames: 3, seconds: 0.1 };
    const before = { presented: 10, mediaTime: 5 };
    expect(counted(count, before, { presented: 11, mediaTime: 0 })).toBe(count);
    expect(counted(count, before, { presented: 11, mediaTime: 5 })).toBe(count);
    expect(counted(count, before, { presented: 11, mediaTime: 5.6 })).toBe(
      count,
    );
    expect(counted(count, before, { presented: 11, mediaTime: 5.5 })).not.toBe(
      count,
    );
    expect(counted(count, before, { presented: 1, mediaTime: 5.03 })).toBe(
      count,
    );
    expect(counted(count, before, { presented: 10, mediaTime: 5.03 })).toBe(
      count,
    );
  });
});

describe('one step of the second player', () => {
  const self = (over: Partial<Follower> = {}): Follower => ({
    time: 12,
    resting: 12,
    paused: false,
    ended: false,
    settling: false,
    ...over,
  });

  it('nudges its speed toward its place while it is close', () => {
    expect(step(leader(), 2, self())).toEqual({ kind: 'rate', rate: 1 });
    expect(step(leader(), 2, self({ time: 12.04 }))).toEqual({
      kind: 'rate',
      rate: expect.closeTo(0.98) as number,
    });
    expect(step(leader(), 2, self({ time: 11.8 }))).toEqual({
      kind: 'rate',
      rate: 1.05,
    });
  });

  it('jumps a little ahead of its place when it is far off, and keeps playing', () => {
    expect(step(leader(), 2, self({ time: 20 }))).toEqual({
      kind: 'jump',
      to: expect.closeTo(12 + SEEK_LEAD_SECONDS) as number,
      play: false,
    });
  });

  it('measures the short way around a repeating file', () => {
    const near = step(leader({ timeSeconds: 59.9 }), 0.2, self({ time: 0.12 }));
    expect(near).toEqual({
      kind: 'rate',
      rate: expect.closeTo(0.99) as number,
    });
  });

  it('leaves its readings alone right after a jump, or while it has none', () => {
    expect(step(leader(), 2, self({ time: 20, settling: true }))).toEqual({
      kind: 'none',
    });
    expect(step(leader(), 2, self({ time: undefined }))).toEqual({
      kind: 'none',
    });
  });

  it('starts at its place when it was paused or had ended', () => {
    const started = {
      kind: 'jump',
      to: expect.closeTo(12 + SEEK_LEAD_SECONDS) as number,
      play: true,
    };
    expect(step(leader(), 2, self({ paused: true }))).toEqual(started);
    expect(step(leader(), 2, self({ ended: true }))).toEqual(started);
    expect(step(leader(), 2, self({ paused: true, settling: true }))).toEqual(
      started,
    );
  });

  it('rests with a paused leader, moved only when it is off its place', () => {
    const paused = leader({ playing: false });
    expect(step(paused, 2, self({ resting: 12.01 }))).toEqual({
      kind: 'rest',
      at: undefined,
    });
    expect(step(paused, 2, self({ resting: 12.03 }))).toEqual({
      kind: 'rest',
      at: 12,
    });
    expect(step(paused, 2, self({ resting: 11.97 }))).toEqual({
      kind: 'rest',
      at: 12,
    });
  });

  it('stays put exactly at the slack', () => {
    const paused = leader({ playing: false, timeSeconds: 0 });
    expect(step(paused, 0, self({ resting: REST_SLACK_SECONDS }))).toEqual({
      kind: 'rest',
      at: undefined,
    });
  });

  it('starts a file with no Start from at its beginning', () => {
    expect(
      step(leader({ timeSeconds: 0.5 }), 0, self({ paused: true })),
    ).toEqual({
      kind: 'jump',
      to: expect.closeTo(0.5 + SEEK_LEAD_SECONDS) as number,
      play: true,
    });
  });

  it('past the end without Repeat: plays the last moment once, then stays', () => {
    const late = leader({ repeat: false, timeSeconds: 59 });
    expect(step(late, 2, self({ resting: 30 }))).toEqual({
      kind: 'jump',
      to: 60 - END_MARGIN_SECONDS,
      play: true,
    });
    expect(
      step(late, 2, self({ resting: 60 - 2 * END_MARGIN_SECONDS })),
    ).toEqual({
      kind: 'none',
    });
    expect(step(late, 2, self({ resting: 59.8 }))).toEqual({
      kind: 'jump',
      to: 60 - END_MARGIN_SECONDS,
      play: true,
    });
    expect(step(late, 2, self({ resting: 30, ended: true }))).toEqual({
      kind: 'none',
    });
  });

  it('runs at its own speed once the leader has ended', () => {
    expect(
      step(leader({ repeat: false, ended: true }), -5, self({ time: 20 })),
    ).toEqual({ kind: 'rate', rate: 1 });
  });
});

describe('a leader with Speed, Start from and End at', () => {
  const windowed = (over: Partial<Leader> = {}) =>
    leader({ startSeconds: 20, endSeconds: 40, ...over });
  const self = (over: Partial<Follower> = {}): Follower => ({
    time: 32,
    resting: 32,
    paused: false,
    ended: false,
    settling: false,
    ...over,
  });

  it('wraps a repeating window between its points', () => {
    expect(aim(windowed({ timeSeconds: 38 }), 4)).toEqual({
      kind: 'play',
      at: 22,
    });
    expect(aim(windowed({ timeSeconds: 21 }), -3)).toEqual({
      kind: 'play',
      at: 38,
    });
  });

  it('plays a place inside the window where it is', () => {
    expect(aim(windowed({ timeSeconds: 25, endSeconds: 50 }), 0)).toEqual({
      kind: 'play',
      at: 25,
    });
  });

  it('rests at Start from before it, and ends at End at', () => {
    const once = { repeat: false };
    expect(aim(windowed({ ...once, timeSeconds: 21 }), -3)).toEqual({
      kind: 'rest',
      at: 20,
    });
    expect(aim(windowed({ ...once, timeSeconds: 38 }), 4)).toEqual({
      kind: 'end',
    });
    expect(aim(windowed({ endSeconds: 20 }), 0)).toEqual({ kind: 'run' });
  });

  it('measures the short way around the window, not the file', () => {
    expect(
      step(
        windowed({ timeSeconds: 20.1 }),
        0,
        self({ time: 39.9, resting: 39.9 }),
      ),
    ).toEqual({ kind: 'rate', rate: expect.closeTo(1.05) as number });
  });

  it('lands a jump inside the window', () => {
    expect(landing(39.995, 40, true, 20)).toBeCloseTo(20.012, 9);
  });

  it('plays at the leader’s speed, nudged by at most 5 % of it', () => {
    const fast = windowed({ timeSeconds: 30, speed: 2 });
    expect(step(fast, 2, self())).toEqual({ kind: 'rate', rate: 2 });
    expect(step(fast, 2, self({ time: 32.2 }))).toEqual({
      kind: 'rate',
      rate: expect.closeTo(2 * (1 - MAX_NUDGE)) as number,
    });
    expect(correction(-0.2, 0.5)).toEqual({
      kind: 'rate',
      rate: expect.closeTo(0.5 * (1 + MAX_NUDGE)) as number,
    });
    expect(step(windowed({ ended: true, speed: 3 }), 0, self())).toEqual({
      kind: 'rate',
      rate: 3,
    });
  });
});
