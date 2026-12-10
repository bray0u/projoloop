import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_MS,
  nextFrame,
  realTimers,
  type FrameTimers,
} from './next-frame';

function handTimers() {
  const frames = new Map<number, () => void>();
  let ids = 0;
  const timers: FrameTimers = {
    frame: (run) => {
      ids += 1;
      frames.set(ids, run);
      return ids;
    },
    cancelFrame: (id) => {
      frames.delete(id);
    },
    timer: (run, ms) => setTimeout(run, ms),
    clearTimer: (id) => {
      clearTimeout(id);
    },
  };
  const frame = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run();
  };
  return { timers, frame, pending: () => frames.size };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('nextFrame', () => {
  it('runs at the next display frame, once, and drops the fallback', () => {
    vi.useFakeTimers();
    const hand = handTimers();
    const run = vi.fn();
    nextFrame(run, hand.timers);
    expect(run).not.toHaveBeenCalled();
    hand.frame();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FALLBACK_MS * 2);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs after the fallback when no display frame comes, once', () => {
    vi.useFakeTimers();
    const hand = handTimers();
    const run = vi.fn();
    nextFrame(run, hand.timers);
    vi.advanceTimersByTime(FALLBACK_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(hand.pending()).toBe(0);
  });
});

describe('realTimers', () => {
  it('uses display frames when there are some', () => {
    vi.useFakeTimers();
    const requested: (() => void)[] = [];
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
      requested.push(run);
      return 7;
    });
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const run = vi.fn();
    nextFrame(run);
    expect(requested).toHaveLength(1);
    requested[0]?.();
    expect(run).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('stands a timer in for display frames where there are none', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', undefined);
    const timers = realTimers();
    const run = vi.fn();
    timers.frame(run);
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(1);
    const canceled = vi.fn();
    timers.cancelFrame(timers.frame(canceled));
    vi.advanceTimersByTime(1);
    expect(canceled).not.toHaveBeenCalled();
  });
});
