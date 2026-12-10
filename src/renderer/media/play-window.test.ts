import { describe, expect, it } from 'vitest';
import { atFrame, playWindow, SHORTEST, WHOLE_FILE } from './play-window';

const timing = (startFrom: number, endAt: number) => ({
  speed: 1,
  startFrom,
  endAt,
});

describe('playWindow', () => {
  it('places the points in the file, in seconds', () => {
    expect(playWindow(timing(0.25, 0.75), 40)).toEqual({
      start: 10,
      end: 30,
      whole: false,
    });
    expect(playWindow(WHOLE_FILE, 40)).toEqual({
      start: 0,
      end: 40,
      whole: true,
    });
  });

  it('is the whole file only with both points at the file’s ends', () => {
    expect(playWindow(timing(0.25, 1), 40).whole).toBe(false);
    expect(playWindow(timing(0, 0.5), 40).whole).toBe(false);
    expect(playWindow(timing(0, 1), 40).whole).toBe(true);
  });

  it('places the points in a file one second long or shorter', () => {
    expect(playWindow(timing(0.25, 0.75), 1)).toEqual({
      start: 0.25,
      end: 0.75,
      whole: false,
    });
  });

  it('plays a file of no known length whole', () => {
    for (const duration of [Number.POSITIVE_INFINITY, Number.NaN, 0]) {
      expect(playWindow(timing(0.25, 0.75), duration)).toEqual({
        start: 0,
        end: Number.POSITIVE_INFINITY,
        whole: true,
      });
    }
  });

  it('plays one frame when End at is not after Start from', () => {
    expect(playWindow(timing(0.5, 0.5), 40)).toEqual({
      start: 20,
      end: 20 + SHORTEST,
      whole: false,
    });
    expect(playWindow(timing(0.5, 0.25), 40).end).toBe(20 + SHORTEST);
  });

  it('keeps a Start from at the very end inside the file', () => {
    const window = playWindow(timing(1, 1), 40);
    expect(window.start).toBeCloseTo(40 - SHORTEST, 9);
    expect(window.end).toBe(40);
  });
});

describe('atFrame', () => {
  const window = playWindow(timing(0.25, 0.75), 40);

  it('ends at End at, half a frame early so the last frame counts', () => {
    expect(atFrame(29, window)).toBeUndefined();
    expect(atFrame(30 - SHORTEST, window)).toBeUndefined();
    expect(atFrame(30 - SHORTEST / 2, window)).toBe('end');
    expect(atFrame(31, window)).toBe('end');
  });

  it('jumps to Start from when it plays before it, past one frame', () => {
    expect(atFrame(10 - SHORTEST, window)).toBeUndefined();
    expect(atFrame(9, window)).toBe('start');
    expect(atFrame(10, window)).toBeUndefined();
  });

  it('leaves the whole file to its own end', () => {
    expect(atFrame(40, playWindow(WHOLE_FILE, 40))).toBeUndefined();
  });
});
