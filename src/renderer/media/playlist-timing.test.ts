import { describe, expect, it } from 'vitest';
import {
  nextChange,
  transitionBeats,
  transitionProgress,
  type PlaylistTiming,
} from './playlist-timing';

const timing = (overrides: Partial<PlaylistTiming>): PlaylistTiming => ({
  changeEvery: 'bars',
  changeCount: 1,
  transition: 'instant',
  transitionBeats: 1,
  ...overrides,
});

describe('nextChange', () => {
  it('counts bars from the start of the bar the entry started in', () => {
    expect(nextChange(timing({ changeCount: 1 }), 0)).toBe(4);
    expect(nextChange(timing({ changeCount: 2 }), 5.5)).toBe(12);
    expect(nextChange(timing({ changeCount: 1 }), 8)).toBe(12);
  });

  it('counts beats from the start of the beat the entry started in', () => {
    expect(
      nextChange(timing({ changeEvery: 'beats', changeCount: 3 }), 2.7),
    ).toBe(5);
    expect(
      nextChange(timing({ changeEvery: 'beats', changeCount: 1 }), 7),
    ).toBe(8);
  });

  it('has none when each entry runs its own length', () => {
    expect(nextChange(timing({ changeEvery: 'entry' }), 3)).toBeUndefined();
  });
});

describe('transitionBeats', () => {
  it('is none for Instant', () => {
    expect(transitionBeats(timing({ transitionBeats: 2 }))).toBe(0);
  });

  it('never runs longer than an entry', () => {
    const fade = { transition: 'crossfade' as const, transitionBeats: 8 };
    expect(transitionBeats(timing({ ...fade, changeCount: 1 }))).toBe(4);
    expect(
      transitionBeats(
        timing({ ...fade, changeEvery: 'beats', changeCount: 2 }),
      ),
    ).toBe(2);
    expect(transitionBeats(timing({ ...fade, changeCount: 4 }))).toBe(8);
    expect(transitionBeats(timing({ ...fade, changeEvery: 'entry' }))).toBe(8);
  });
});

describe('transitionProgress', () => {
  it('goes from 0 at the change to 1 at its end, then stays', () => {
    expect(transitionProgress(10, 2, 10)).toBe(0);
    expect(transitionProgress(10, 2, 11)).toBe(0.5);
    expect(transitionProgress(10, 2, 13)).toBe(1);
  });

  it('is done at once for a transition with no length', () => {
    expect(transitionProgress(10, 0, 10)).toBe(1);
  });
});
