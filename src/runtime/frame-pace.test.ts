import { describe, expect, it } from 'vitest';
import { paced, type Pace } from './frame-pace';

function drawn(rate: 60 | 30, times: readonly number[]): number[] {
  let pace: Pace = { rate, due: undefined };
  return times.filter((time) => {
    const next = paced(pace, time);
    if (next === undefined) return false;
    pace = next;
    return true;
  });
}

const refreshes = (hz: number, count: number) =>
  Array.from({ length: count }, (_, at) => (at * 1000) / hz);

describe('paced (238)', () => {
  it('draws every frame of a 60 Hz screen at 60', () => {
    const times = refreshes(59.95, 120);
    expect(drawn(60, times)).toEqual(times);
  });

  it('draws every other frame of a 60 Hz screen at 30', () => {
    const times = refreshes(59.95, 120);
    expect(drawn(30, times)).toEqual(times.filter((_, at) => at % 2 === 0));
  });

  it('draws 60 a second on a 144 Hz screen, never two frames in a row', () => {
    const times = refreshes(144, 144 * 4);
    const kept = drawn(60, times);
    expect(kept.length).toBeGreaterThanOrEqual(239);
    expect(kept.length).toBeLessThanOrEqual(241);
    const gaps = kept.slice(1).map((time, at) => time - (kept[at] ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThan(1000 / 144 + 1);
  });

  it('draws at once after a long wait, and never catches up on the frames missed', () => {
    const kept = drawn(30, [0, 500, 516.7, 533.3, 550]);
    expect(kept).toEqual([0, 500, 533.3]);
  });

  it('draws a frame exactly a quarter interval early', () => {
    const interval = 1000 / 60;
    expect(paced({ rate: 60, due: 100 }, 100 - interval / 4)).toEqual({
      rate: 60,
      due: 100 + interval,
    });
  });

  it('keeps the due time a frame exactly one interval late', () => {
    const interval = 1000 / 30;
    expect(paced({ rate: 30, due: 0 }, interval)).toEqual({
      rate: 30,
      due: interval,
    });
  });
});
