import { describe, expect, it } from 'vitest';
import type { HistoryFrame, HistoryState } from './history';
import {
  anchored,
  beatLength,
  held,
  keeps,
  readAt,
  span,
  WINDOW_SLOTS,
  windowExtent,
  windowWork,
} from './window';

const NEW: HistoryState = {
  seeded: false,
  written: 0,
  frozen: false,
  releasedAt: undefined,
  last: undefined,
  carry: 0,
  anchor: undefined,
  since: undefined,
};

const frame = (
  state: Partial<HistoryState> = {},
  changes: Partial<HistoryFrame> = {},
): HistoryFrame => ({
  state: { ...NEW, ...state },
  now: 1000,
  seconds: 1 / 60,
  aspect: 16 / 9,
  perBeat: 0.5,
  held: false,
  ...changes,
});

describe('a frame window', () => {
  it('keeps half the scene, rounded up', () => {
    expect(windowExtent({ width: 1921, height: 1080 })).toEqual({
      width: 961,
      height: 540,
    });
  });

  it('holds 4 seconds at 30 frames a second', () => {
    expect(WINDOW_SLOTS).toBe(120);
  });

  it('measures beats in kept frames, never past 4 s, never under one', () => {
    expect(span(1, 0.5)).toBe(15);
    expect(span(4, 2)).toBe(120);
    expect(span(0.001, 0.5)).toBe(1);
  });

  it('measures a beat from the last two seen', () => {
    expect(beatLength({ beat: 4, now: 1000 }, { beat: 6, now: 2000 })).toBe(
      0.5,
    );
    expect(beatLength(undefined, { beat: 6, now: 2000 })).toBeUndefined();
  });

  it('keeps 30 to 300 BPM, and nothing when the clock goes back', () => {
    expect(beatLength({ beat: 0, now: 0 }, { beat: 1, now: 200 })).toBe(0.2);
    expect(beatLength({ beat: 0, now: 0 }, { beat: 1, now: 2000 })).toBe(2);
    expect(
      beatLength({ beat: 0, now: 0 }, { beat: 1, now: 199 }),
    ).toBeUndefined();
    expect(
      beatLength({ beat: 0, now: 0 }, { beat: 1, now: 2001 }),
    ).toBeUndefined();
    expect(
      beatLength({ beat: 3, now: 0 }, { beat: 3, now: 500 }),
    ).toBeUndefined();
    expect(
      beatLength({ beat: 3, now: 0 }, { beat: 2, now: 500 }),
    ).toBeUndefined();
  });

  it('keeps its first frame, then one each 30th of a second', () => {
    expect(keeps({ seeded: false, carry: 0 }, 0)).toEqual({
      keep: true,
      carry: 0,
    });
    expect(keeps({ seeded: true, carry: 0 }, 1 / 60)).toEqual({
      keep: false,
      carry: 1 / 60,
    });
    const second = keeps({ seeded: true, carry: 1 / 60 }, 1 / 60);
    expect(second.keep).toBe(true);
    expect(second.carry).toBeCloseTo(0);
  });

  it('keeps one frame at most after a long one, and owes no burst', () => {
    const late = keeps({ seeded: true, carry: 0 }, 0.1);
    expect(late.keep).toBe(true);
    expect(late.carry).toBeCloseTo(1 / 30);
  });

  it('holds the last 120 kept frames', () => {
    expect(held(0)).toEqual({ oldest: 0, newest: 0 });
    expect(held(10)).toEqual({ oldest: 0, newest: 9 });
    expect(held(200)).toEqual({ oldest: 80, newest: 199 });
  });

  it('reads between the two kept frames around a place', () => {
    expect(readAt(4.25, 10)).toEqual({ a: 4, b: 5, t: 0.25 });
  });

  it('reads the oldest or the newest frame held past either end', () => {
    expect(readAt(-3, 10)).toEqual({ a: 0, b: 1, t: 0 });
    expect(readAt(50, 10)).toEqual({ a: 9, b: 9, t: 0 });
    expect(readAt(10, 200)).toEqual({ a: 80, b: 81, t: 0 });
  });

  it('wraps a place to its slot', () => {
    expect(readAt(130.5, 200)).toEqual({ a: 10, b: 11, t: 0.5 });
  });
});

describe('one frame of a window effect', () => {
  it('keeps the input in the next slot and shows it live', () => {
    const work = windowWork(() => ({ live: true }), frame());
    expect(work.before).toEqual([0]);
    expect(work.state).toEqual({ written: 1, carry: 0 });
    expect([...work.uniforms]).toEqual([0, 0, 0, 1]);
  });

  it('reads two places and their weight', () => {
    const work = windowWork(
      () => ({ at: 2.5, also: { at: 0, weight: 0.25 } }),
      frame({ seeded: true, written: 4, carry: 0 }),
    );
    expect(work.before).toEqual([]);
    expect(work.window).toEqual([2, 3, 0, 1]);
    expect([...work.uniforms]).toEqual([0.5, 0, 0.25, 0]);
  });

  it('gives the place the count of frames kept after this one', () => {
    const seen: number[] = [];
    windowWork(
      (written) => {
        seen.push(written);
        return { live: true };
      },
      frame({ seeded: true, written: 7, carry: 1 / 30 }),
    );
    expect(seen).toEqual([8]);
  });

  it('keeps nothing while still or paused, once it holds a frame', () => {
    const still = windowWork(
      () => ({ at: 0 }),
      frame({ seeded: true, written: 3, carry: 1 / 30 }),
      true,
    );
    expect(still.before).toEqual([]);
    const paused = windowWork(
      () => ({ at: 0 }),
      frame({ seeded: true, written: 3, carry: 1 / 30 }, { held: true }),
    );
    expect(paused.before).toEqual([]);
    expect(paused.state).toEqual({ written: 3, carry: 1 / 30 });
  });

  it('keeps its first frame even when still: there is nothing else to show', () => {
    const work = windowWork(() => ({ at: 0 }), frame(), true);
    expect(work.before).toEqual([0]);
  });
});

describe('a held moment', () => {
  it('starts at the newest kept frame, now', () => {
    expect(anchored(true, frame({ written: 10 }, { now: 5000 }))).toEqual({
      anchor: 9,
      since: 5000,
      seconds: 0,
    });
  });

  it('keeps its start while on, and counts the time since', () => {
    expect(
      anchored(true, frame({ anchor: 3, since: 1000 }, { now: 3500 })),
    ).toEqual({ anchor: 3, since: 1000, seconds: 2.5 });
  });

  it('keeps a start at the first kept frame, at time 0', () => {
    expect(
      anchored(true, frame({ written: 10, anchor: 0, since: 0 }, { now: 500 })),
    ).toEqual({ anchor: 0, since: 0, seconds: 0.5 });
  });

  it('lets go when off', () => {
    expect(anchored(false, frame({ anchor: 3, since: 1000 }))).toEqual({
      anchor: undefined,
      since: undefined,
      seconds: 0,
    });
  });
});
