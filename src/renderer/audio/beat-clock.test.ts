import { describe, expect, it } from 'vitest';
import {
  addTap,
  beatPosition,
  savedBpm,
  tappedTempo,
  withDownbeat,
  withTaps,
  withTempo,
} from './beat-clock';

const at120 = { bpm: 120, anchor: 1000 };

describe('the beat clock', () => {
  it('counts beats from its anchor at its tempo', () => {
    expect(beatPosition(at120, 1000)).toBe(0);
    expect(beatPosition(at120, 1500)).toBe(1);
    expect(beatPosition(at120, 3250)).toBe(4.5);
    expect(beatPosition(at120, 750)).toBe(-0.5);
  });

  it('changes tempo without moving the current position', () => {
    const faster = withTempo(at120, 140, 3000);
    expect(faster.bpm).toBe(140);
    expect(beatPosition(faster, 3000)).toBeCloseTo(4);
    expect(beatPosition(faster, 3000 + 60_000 / 140)).toBeCloseTo(5);
  });

  it('puts beat 1 on the nearest bar line, keeping the tempo', () => {
    const late = withDownbeat(at120, 3300);
    expect(late.bpm).toBe(120);
    expect(beatPosition(late, 3300)).toBeCloseTo(4);
    const early = withDownbeat(at120, 2900);
    expect(beatPosition(early, 2900)).toBeCloseTo(4);
    expect(beatPosition(withDownbeat(at120, 1900), 1900)).toBeCloseTo(0);
  });
});

describe('tap tempo', () => {
  it('keeps a sequence of taps, starting again after a long gap', () => {
    expect(addTap([], 100)).toEqual([100]);
    expect(addTap([100], 600)).toEqual([100, 600]);
    expect(addTap([100, 600], 2601)).toEqual([2601]);
    expect(addTap([100, 600], 2600)).toEqual([100, 600, 2600]);
    expect(addTap([100], 100)).toEqual([100]);
  });

  it('keeps only the latest eight taps', () => {
    let taps: number[] = [];
    for (let i = 0; i < 10; i++) taps = addTap(taps, i * 500);
    expect(taps).toEqual([1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500]);
  });

  it('finds the tempo through uneven taps, and the time of the last beat', () => {
    expect(tappedTempo([1000])).toBeUndefined();
    expect(tappedTempo([1000, 1500])).toEqual({ bpm: 120, lastBeat: 1500 });
    const uneven = tappedTempo([0, 510, 990, 1500])!;
    expect(uneven.bpm).toBeCloseTo(120, 0);
    expect(uneven.lastBeat).toBeCloseTo(1497, 0);
  });

  it('sets the clock so the last tap is on a whole beat', () => {
    const tapped = withTaps(at120, { bpm: 100, lastBeat: 3100 });
    expect(tapped.bpm).toBe(100);
    expect(beatPosition(tapped, 3100)).toBeCloseTo(4);
  });

  it('saves a tapped BPM to one decimal, inside the range', () => {
    expect(savedBpm(127.96, { min: 20, max: 300 })).toBe(128);
    expect(savedBpm(127.44, { min: 20, max: 300 })).toBe(127.4);
    expect(savedBpm(400, { min: 20, max: 300 })).toBe(300);
    expect(savedBpm(5, { min: 20, max: 300 })).toBe(20);
  });
});
