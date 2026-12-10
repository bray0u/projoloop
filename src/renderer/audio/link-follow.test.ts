import { describe, expect, it } from 'vitest';
import { beatPosition } from './beat-clock';
import { afterLinkReading, firstLinkFollow } from './link-follow';

const start = firstLinkFollow({ bpm: 120, anchor: 0 });

describe('following Ableton Link', () => {
  it('starts alone, on the clock as it is', () => {
    expect(start).toEqual({
      clock: { bpm: 120, anchor: 0 },
      bpm: 120,
      apps: 0,
      available: true,
      locked: false,
    });
  });

  it("joins the session's tempo and its place in the bar", () => {
    const next = afterLinkReading(
      start,
      { peers: 3, tempo: 124, phase: 3.5 },
      1000,
    );
    expect(next).toMatchObject({ bpm: 124, apps: 3, locked: true });
    expect(next.clock.bpm).toBe(124);
    expect(beatPosition(next.clock, 1000) % 4).toBeCloseTo(3.5);
    expect(beatPosition(next.clock, 1000)).toBeGreaterThanOrEqual(2);
  });

  it('then only nudges the tempo while the session runs on', () => {
    let state = afterLinkReading(
      start,
      { peers: 1, tempo: 120, phase: 0 },
      1000,
    );
    const before = beatPosition(state.clock, 1010);
    state = afterLinkReading(
      state,
      { peers: 1, tempo: 120, phase: 0.04 },
      1010,
    );
    expect(beatPosition(state.clock, 1010)).toBeCloseTo(before);
    expect(state.clock.bpm).toBeGreaterThan(120);
  });

  it('alone, keeps the clock and the last tempo, and joins again later', () => {
    const joined = afterLinkReading(
      start,
      { peers: 2, tempo: 130, phase: 1 },
      1000,
    );
    const alone = afterLinkReading(
      joined,
      { peers: 0, tempo: 120, phase: 0 },
      1100,
    );
    expect(alone).toEqual({ ...joined, apps: 0, locked: false });
    const back = afterLinkReading(
      alone,
      { peers: 1, tempo: 128, phase: 2 },
      2000,
    );
    expect(back.locked).toBe(true);
    expect(beatPosition(back.clock, 2000) % 4).toBeCloseTo(2);
  });

  it('alone, keeps the session tempo exactly, not the pulled one', () => {
    let state = afterLinkReading(start, { peers: 1, tempo: 126, phase: 0 }, 0);
    state = afterLinkReading(state, { peers: 1, tempo: 126, phase: 0.5 }, 10);
    expect(state.clock.bpm).not.toBe(126);
    const position = beatPosition(state.clock, 20);
    const alone = afterLinkReading(
      state,
      { peers: 0, tempo: 120, phase: 0 },
      20,
    );
    expect(alone.clock.bpm).toBe(126);
    expect(beatPosition(alone.clock, 20)).toBeCloseTo(position);
  });

  it('keeps the tempo in the BPM range', () => {
    const fast = afterLinkReading(start, { peers: 1, tempo: 600, phase: 0 }, 0);
    expect(fast.bpm).toBe(300);
  });

  it('says unavailable where the runtime has no Link, keeping the clock', () => {
    const none = afterLinkReading(start, null, 1000);
    expect(none).toEqual({ ...start, available: false });
  });
});
