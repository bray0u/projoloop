import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  setBeatSource,
  setCompensation,
  setManualBpm,
} from '../../domain/audio-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createGlobalClock, heldFloor } from './global-clock';

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  let time = 1000;
  const now = () => time;
  const clock = createGlobalClock({ store, now });
  return {
    store,
    clock,
    at: (t: number) => {
      time = t;
    },
    labels: () => store.getState().undoStack.map((entry) => entry.label),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('holding after the clock changes', () => {
  const was = { bpm: 120, anchor: 0 };

  it('reads from where the new clock reaches what was shown, when behind', () => {
    expect(heldFloor(was, { bpm: 60, anchor: 0 }, 1000, -Infinity)).toBe(2000);
    expect(heldFloor(was, { bpm: 60, anchor: 0 }, 1000, 3000)).toBe(3000);
  });

  it('changes nothing when the new clock is level or ahead', () => {
    expect(heldFloor(was, { bpm: 240, anchor: 0 }, 1000, 500)).toBe(500);
    expect(heldFloor(was, was, 1000, 500)).toBe(500);
  });
});

describe('the Global Beat Clock', () => {
  it('follows the saved settings', () => {
    const { clock, store } = setup();
    expect(clock.status.getState()).toEqual({
      bpm: 120,
      source: 'manual',
      health: 'manual',
      confidence: null,
      apps: null,
      steady: false,
      compensation: 0,
      taps: 0,
    });
    expect(clock.position(2000)).toBe(2);
    store.commit(setManualBpm(60));
    expect(clock.status.getState().bpm).toBe(60);
  });

  it('taps the saved clock, then saves the tapped BPM as one edit', () => {
    const { clock, store, labels } = setup();
    clock.tap(1000);
    clock.tap(1600);
    expect(clock.status.getState().bpm).toBeCloseTo(100);
    expect(clock.status.getState().taps).toBe(2);
    vi.advanceTimersByTime(3000);
    expect(store.getState().project.beatClock.bpm).toBe(100);
    expect(labels()).toHaveLength(1);
  });
});

describe('timing compensation', () => {
  it('reads ahead when negative', () => {
    const { clock, store } = setup();
    store.commit(setCompensation(-250));
    expect(clock.position(2000)).toBeCloseTo(2.5);
    store.commit(setCompensation(0));
    expect(clock.position(2000)).toBeCloseTo(2);
  });

  it('reads behind when positive, holding when raised until real time catches up', () => {
    const { clock, store, at } = setup();
    at(2000);
    store.commit(setCompensation(200));
    expect(clock.position(2000)).toBeCloseTo(2);
    expect(clock.position(2150)).toBeCloseTo(2);
    expect(clock.position(2300)).toBeCloseTo(2.2);
  });

  it('jumps forward when lowered', () => {
    const { clock, store, at } = setup();
    store.commit(setCompensation(200));
    at(3000);
    store.commit(setCompensation(-100));
    expect(clock.position(3000)).toBeCloseTo(4.2);
  });

  describe.each([250, -250])('at %i ms, never goes back', (ms) => {
    function across(change: (s: ReturnType<typeof setup>) => void) {
      const s = setup();
      s.store.commit(setCompensation(ms));
      s.at(5000);
      const before = s.clock.position(5000);
      change(s);
      return { before, after: s.clock.position(5000), clock: s.clock };
    }

    it.each([
      ['a faster BPM', 200],
      ['a slower BPM', 60],
    ])('on %s', (_label, bpm) => {
      const { before, after } = across(({ store }) => {
        store.commit(setManualBpm(bpm));
      });
      expect(after).toBeGreaterThanOrEqual(before - 1e-9);
    });

    it('on a tapped tempo', () => {
      const { before, after } = across(({ clock }) => {
        clock.tap(4600);
        clock.tap(5000);
      });
      expect(after).toBeGreaterThanOrEqual(before - 1e-9);
    });

    it('on a detected tempo pull', () => {
      const { before, after } = across(({ store, clock }) => {
        const main = store.getState().project.audioInputs[0]!.id;
        store.commit(setBeatSource('audio', main));
        clock.saved.follow({ bpm: 120, beat: 4900 }, 4950, 0.8);
        clock.saved.follow({ bpm: 180, beat: 4990 }, 5000, 0.8);
      });
      expect(after).toBeGreaterThanOrEqual(before - 1e-9);
    });

    it('keeps counting once real time catches up', () => {
      const { after, clock } = across(({ store }) => {
        store.commit(setManualBpm(200));
      });
      expect(clock.position(6000)).toBeGreaterThan(after + 2);
    });
  });

  it('is never applied to the clock that Tap and detection feed', () => {
    const { clock, store } = setup();
    store.commit(setCompensation(-250));
    expect(clock.saved.position(2000)).toBeCloseTo(2);
  });
});
