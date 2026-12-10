import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShowClock, laterBy, type FrameSource } from './display-frames';

function handSource() {
  const waiting = new Map<number, () => void>();
  let ids = 0;
  const source: FrameSource = {
    request(run) {
      ids += 1;
      waiting.set(ids, run);
      return ids;
    },
    cancel(id) {
      waiting.delete(id);
    },
  };
  return {
    source,
    pending: () => waiting.size,
    step() {
      const due = [...waiting.values()];
      waiting.clear();
      for (const run of due) run();
    },
  };
}

function clockWith(editor = handSource()) {
  let time = 0;
  const report = vi.fn();
  const clock = createShowClock(editor.source, () => time, report);
  return {
    clock,
    editor,
    report,
    at: (ms: number) => {
      time = ms;
    },
  };
}

describe('the show clock', () => {
  it('ticks on the editor while no output is followed', () => {
    const { clock, editor } = clockWith();
    const tick = vi.fn();
    clock.frames(tick);
    editor.step();
    editor.step();
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('gives each tick the time of its frame', () => {
    const { clock, editor, at } = clockWith();
    const tick = vi.fn();
    clock.frames(tick);
    at(16.5);
    editor.step();
    at(33);
    editor.step();
    expect(tick.mock.calls).toEqual([[16.5], [33]]);
  });

  it('moves to an output once followed, and back once released', () => {
    const { clock, editor } = clockWith();
    const output = handSource();
    const tick = vi.fn();
    clock.frames(tick);
    const release = clock.follow(output.source);
    expect(editor.pending()).toBe(0);
    output.step();
    output.step();
    expect(tick).toHaveBeenCalledTimes(2);
    release();
    expect(output.pending()).toBe(0);
    editor.step();
    expect(tick).toHaveBeenCalledTimes(3);
  });

  it('follows the first output still open', () => {
    const { clock, editor } = clockWith();
    const first = handSource();
    const second = handSource();
    const tick = vi.fn();
    clock.frames(tick);
    const releaseFirst = clock.follow(first.source);
    clock.follow(second.source);
    second.step();
    expect(tick).not.toHaveBeenCalled();
    first.step();
    expect(tick).toHaveBeenCalledOnce();
    releaseFirst();
    releaseFirst();
    second.step();
    editor.step();
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('runs a next tick once', () => {
    const { clock, editor } = clockWith();
    const tick = vi.fn();
    clock.next(tick);
    editor.step();
    editor.step();
    expect(tick).toHaveBeenCalledOnce();
    expect(editor.pending()).toBe(0);
  });

  it('asks no frame from an output opened or closed while nothing waits', () => {
    const { clock, editor } = clockWith();
    const output = handSource();
    const tick = vi.fn();
    const stop = clock.next(tick);
    editor.step();
    stop();
    const release = clock.follow(output.source);
    release();
    expect(output.pending()).toBe(0);
    expect(editor.pending()).toBe(0);
    expect(tick).toHaveBeenCalledOnce();
  });

  it('asks no frame once every tick is stopped', () => {
    const { clock, editor } = clockWith();
    const tick = vi.fn();
    const stopLoop = clock.frames(tick);
    const stopOnce = clock.next(tick);
    stopOnce();
    expect(editor.pending()).toBe(1);
    stopLoop();
    expect(editor.pending()).toBe(0);
    editor.step();
    expect(tick).not.toHaveBeenCalled();
  });

  it('stops a loop from inside its own tick', () => {
    const { clock, editor } = clockWith();
    const tick = vi.fn(() => {
      stop();
    });
    const stop = clock.frames(tick);
    editor.step();
    editor.step();
    expect(tick).toHaveBeenCalledOnce();
    expect(editor.pending()).toBe(0);
  });

  it('ticks on when an output fails to cancel its frame as it goes', () => {
    const { clock, editor } = clockWith();
    const output = handSource();
    const failing: FrameSource = {
      request: (run) => output.source.request(run),
      cancel() {
        throw new Error('no cancel');
      },
    };
    const tick = vi.fn();
    clock.frames(tick);
    const release = clock.follow(failing);
    expect(release).toThrow('no cancel');
    editor.step();
    expect(tick).toHaveBeenCalledOnce();
  });

  it('keeps the other ticks going when one throws, and reports the error', () => {
    const { clock, editor, report } = clockWith();
    const broken = new Error('broken');
    const tick = vi.fn();
    clock.frames(() => {
      throw broken;
    });
    clock.frames(tick);
    editor.step();
    editor.step();
    expect(tick).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledWith(broken);
    expect(report).toHaveBeenCalledTimes(2);
  });
});

describe('laterBy', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs once, after the given milliseconds', () => {
    const run = vi.fn();
    laterBy(run, 300);
    vi.advanceTimersByTime(299);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledOnce();
  });

  it('never runs once cancelled', () => {
    const run = vi.fn();
    const cancel = laterBy(run, 300);
    vi.advanceTimersByTime(100);
    cancel();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });
});
