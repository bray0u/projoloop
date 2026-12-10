import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBeatSource, setManualBpm } from '../../domain/audio-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { beatPosition } from './beat-clock';
import {
  afterDetection,
  afterSettings,
  createBeatClock,
  followed,
  nextStatus,
  settledOnSaved,
  smoothedConfidence,
} from './clock-runtime';

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  let time = 1000;
  const clock = createBeatClock({ store, now: () => time });
  const main = store.getState().project.audioInputs[0]!.id;
  return {
    store,
    clock,
    main,
    at: (t: number) => {
      time = t;
    },
    bpm: () => store.getState().project.beatClock.bpm,
    labels: () => store.getState().undoStack.map((entry) => entry.label),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the running beat clock', () => {
  it('starts at the saved BPM, on beat 0 now', () => {
    const { clock } = setup();
    expect(clock.status.getState()).toEqual({
      bpm: 120,
      source: 'manual',
      health: 'manual',
      confidence: null,
      apps: null,
      steady: false,
    });
    expect(clock.position(1000)).toBe(0);
    expect(clock.position(2000)).toBe(2);
  });

  it('follows a typed BPM without a jump', () => {
    const { clock, store, at } = setup();
    at(2000);
    store.commit(setManualBpm(60));
    expect(clock.status.getState().bpm).toBe(60);
    expect(clock.position(2000)).toBeCloseTo(2);
    expect(clock.position(3000)).toBeCloseTo(3);
  });

  it('takes tempo and phase from taps, and saves the BPM once tapping stops', () => {
    const { clock, bpm, labels } = setup();
    for (const t of [5000, 5600, 6200, 6800]) clock.tap(t);
    expect(clock.status.getState().bpm).toBeCloseTo(100);
    expect(clock.position(6800) % 1).toBeCloseTo(0);
    expect(bpm()).toBe(120);
    vi.advanceTimersByTime(2000);
    expect(bpm()).toBe(100);
    expect(labels()).toEqual(['beat.tap']);
  });

  it('saves nothing for a single tap, or when the tapped BPM is the saved one', () => {
    const { clock, labels } = setup();
    clock.tap(5000);
    vi.advanceTimersByTime(3000);
    clock.tap(9000);
    clock.tap(9500);
    vi.advanceTimersByTime(3000);
    expect(labels()).toEqual([]);
  });

  it('waits for the last tap before it saves', () => {
    const { clock, labels } = setup();
    clock.tap(5000);
    clock.tap(5600);
    vi.advanceTimersByTime(1500);
    clock.tap(6200);
    vi.advanceTimersByTime(1500);
    expect(labels()).toEqual([]);
    vi.advanceTimersByTime(500);
    expect(labels()).toEqual(['beat.tap']);
  });

  it('settles on the saved BPM when the taps round to it, or pass the range', () => {
    const { clock, store, labels } = setup();
    for (const t of [5000, 5500.1, 6000.2, 6500.3]) clock.tap(t);
    expect(clock.status.getState().bpm).not.toBe(120);
    vi.advanceTimersByTime(3000);
    expect(labels()).toEqual([]);
    expect(clock.status.getState().bpm).toBe(120);
    store.commit(setManualBpm(300));
    for (const t of [20_000, 20_187.5, 20_375, 20_562.5]) clock.tap(t);
    vi.advanceTimersByTime(3000);
    expect(clock.status.getState().bpm).toBe(300);
  });

  it('saves pending taps when the project closes', () => {
    const { clock, bpm } = setup();
    clock.tap(5000);
    clock.tap(5400);
    clock.dispose();
    expect(bpm()).toBe(150);
  });

  it('with the audio source, a tap marks beat 1 and keeps the tempo', () => {
    const { clock, store, main, labels } = setup();
    store.commit(setBeatSource('audio', main));
    expect(clock.status.getState().health).toBe('listening');
    clock.tap(2100);
    expect(clock.position(2100) % 4).toBeCloseTo(0);
    expect(clock.status.getState().bpm).toBe(120);
    vi.advanceTimersByTime(3000);
    expect(labels()).toEqual(['beat.source']);
  });

  it('follows a trusted detected beat, then holds when detection loses it', () => {
    const { clock, store, main } = setup();
    clock.follow({ bpm: 90, beat: 1500 }, 1500, 0.8);
    expect(clock.status.getState().bpm).toBe(120);
    store.commit(setBeatSource('audio', main));
    clock.follow(undefined, 1500, 0);
    expect(clock.status.getState().health).toBe('listening');
    clock.follow({ bpm: 90, beat: 1500 }, 1600, 0.8);
    expect(clock.status.getState()).toMatchObject({
      bpm: 90,
      health: 'locked',
    });
    expect(clock.position(1500) % 1).toBeCloseTo(0);
    clock.follow(undefined, 1700, 0);
    expect(clock.status.getState()).toMatchObject({
      bpm: 90,
      health: 'holding',
    });
    store.commit(setBeatSource('manual', null));
    expect(clock.status.getState()).toMatchObject({
      health: 'manual',
      bpm: 120,
    });
  });

  it('shows detection confidence, smoothed, only with the audio source', () => {
    const { clock, store, main, at } = setup();
    expect(clock.status.getState().confidence).toBeNull();
    store.commit(setBeatSource('audio', main));
    expect(clock.status.getState().confidence).toBe(0);
    clock.follow(undefined, 2000, 0.8);
    expect(clock.status.getState().confidence).toBeCloseTo(0.8 * 0.632, 2);
    clock.follow(undefined, 12_000, 0.8);
    expect(clock.status.getState().confidence).toBeCloseTo(0.8);
    at(13_000);
    store.commit(setBeatSource('manual', null));
    expect(clock.status.getState().confidence).toBeNull();
  });

  it('keeps the detected tempo shown on a tap while it follows the beat', () => {
    const { clock, store, main } = setup();
    store.commit(setBeatSource('audio', main));
    clock.follow({ bpm: 120, beat: 1000 }, 1000, 1);
    clock.follow({ bpm: 120, beat: 1010 }, 1100, 1);
    expect(clock.timing().bpm).not.toBe(120);
    clock.tap(1200);
    expect(clock.status.getState().bpm).toBe(120);
  });

  it('holds the shown tempo, without the pull, once detection loses the beat', () => {
    const { clock, store, main } = setup();
    store.commit(setBeatSource('audio', main));
    clock.follow({ bpm: 120, beat: 1000 }, 1000, 1);
    clock.follow({ bpm: 120, beat: 1010 }, 1100, 1);
    expect(clock.timing().bpm).not.toBe(120);
    clock.follow(undefined, 1200, 0);
    expect(clock.status.getState()).toMatchObject({
      bpm: 120,
      health: 'holding',
    });
    expect(clock.timing().bpm).toBe(120);
  });

  it('changes nothing with no detected beat while not locked', () => {
    const shown = { health: 'listening' as const, bpm: 120 };
    expect(
      afterDetection({ bpm: 120, anchor: 0 }, shown, undefined, 1000),
    ).toBeUndefined();
  });

  it('moves confidence by nothing when no time has passed', () => {
    const { clock, store, main } = setup();
    store.commit(setBeatSource('audio', main));
    clock.follow(undefined, 1000, 0.8);
    expect(clock.status.getState().confidence).toBe(0);
  });
});

describe('smoothing confidence', () => {
  it('moves toward each new value over about a second', () => {
    expect(smoothedConfidence(0.2, 0.9, 0)).toBe(0.2);
    expect(smoothedConfidence(0, 1, 1000)).toBeCloseTo(0.632, 3);
    expect(smoothedConfidence(1, 0, 10_000)).toBeCloseTo(0, 3);
  });
});

describe('following detected beats', () => {
  const clock = { bpm: 120, anchor: 0 };

  it('locks by jumping forward to the nearest detected beat, never back', () => {
    const late = followed(clock, { bpm: 120, beat: 950 }, 1000, false);
    expect(beatPosition(late, 1000)).toBeCloseTo(2.1);
    expect(beatPosition(late, 950) % 1).toBeCloseTo(0);
    const early = followed(clock, { bpm: 120, beat: 1050 }, 1000, false);
    expect(beatPosition(early, 1000)).toBeCloseTo(2.9);
  });

  it('once locked, only nudges the tempo, so the position never jumps', () => {
    let current = { bpm: 120, anchor: 0 };
    const detected = { bpm: 120, beat: 1100 };
    let time = 1000;
    for (let i = 0; i < 16; i++) {
      const before = beatPosition(current, time);
      current = followed(current, detected, time, true);
      expect(beatPosition(current, time)).toBeCloseTo(before);
      time += 250;
    }
    const error = beatPosition(current, time) - (time - 1100) / 500;
    expect(Math.abs(error - Math.round(error))).toBeLessThan(0.02);
  });

  it('pulls the tempo by at most a tenth', () => {
    const pulled = followed(clock, { bpm: 120, beat: 1240 }, 1000, true);
    expect(pulled.bpm).toBeGreaterThanOrEqual(108);
    expect(pulled.bpm).toBeLessThanOrEqual(132);
  });

  it('pulls by half the phase error', () => {
    const pulled = followed(clock, { bpm: 120, beat: 990 }, 1000, true);
    expect(pulled.bpm).toBeCloseTo(120 * 1.01);
  });

  it('locks without a jump when the detected beat falls on the clock', () => {
    const same = followed(clock, { bpm: 120, beat: 1000 }, 1000, false);
    expect(beatPosition(same, 1000)).toBeCloseTo(2);
  });

  it('follows a bar line when given a bar: the place in the bar', () => {
    const bar = followed(clock, { bpm: 120, beat: 250 }, 1000, false, 4);
    expect(beatPosition(bar, 1000)).toBeCloseTo(5.5);
    expect(beatPosition(bar, 1000) % 4).toBeCloseTo(1.5);
  });

  it('once locked to a bar, nudges the tempo by the error in the bar', () => {
    const pulled = followed(clock, { bpm: 120, beat: -10 }, 1000, true, 4);
    expect(pulled.bpm).toBeCloseTo(120 * 1.01);
  });
});

describe('a clock on the audio source, when its settings change', () => {
  const clock = { bpm: 128, anchor: 0 };
  const audio = {
    source: 'audio' as const,
    bpm: 120,
    input: null,
  };

  it('keeps the detected tempo when tapping stops', () => {
    expect(settledOnSaved(clock, audio, 1000)).toBe(clock);
  });

  it('keeps the detected tempo when the saved BPM changes', () => {
    const change = afterSettings(clock, audio, { ...audio, bpm: 100 }, 1000);
    expect(change.clock).toBe(clock);
  });
});

describe('a project saved with the audio source', () => {
  it('opens listening, at the saved BPM', () => {
    const project = createNewProject(sequentialIds());
    const store = createProjectStore({
      ...project,
      beatClock: {
        source: 'audio',
        bpm: 100,
        input: project.audioInputs[0]!.id,
        compensation: 0,
      },
    });
    expect(createBeatClock({ store }).status.getState()).toEqual({
      bpm: 100,
      source: 'audio',
      health: 'listening',
      confidence: 0,
      apps: null,
      steady: false,
    });
  });
});

describe('the clock on MIDI clock', () => {
  function send(
    clock: ReturnType<typeof createBeatClock>,
    bpm: number,
    count: number,
    start: number,
  ) {
    const gap = 60_000 / bpm / 24;
    let time = start;
    for (let index = 0; index < count; index++) {
      time = start + index * gap;
      clock.midi('tick', time);
    }
    return time;
  }

  it('starts with no MIDI clock, then follows the ticks of the device', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('midi', null));
    expect(clock.status.getState()).toMatchObject({
      source: 'midi',
      health: 'no-clock',
      bpm: 120,
    });
    clock.midi('start', 999);
    const last = send(clock, 128, 24 * 4 + 1, 1000);
    expect(clock.status.getState().health).toBe('clock');
    expect(clock.status.getState().bpm).toBeCloseTo(128, 6);
    const position = clock.position(last);
    expect(Math.abs(position - Math.round(position / 4) * 4)).toBeLessThan(
      0.05,
    );
  });

  it('says no MIDI clock 2 s after the last tick and keeps its tempo', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('midi', null));
    const last = send(clock, 128, 60, 1000);
    clock.checkMidi(last + 1000);
    expect(clock.status.getState().health).toBe('clock');
    clock.checkMidi(last + 2500);
    expect(clock.status.getState()).toMatchObject({
      health: 'no-clock',
      bpm: expect.closeTo(128, 6) as number,
    });
  });

  it('hears no tick while the tempo comes from elsewhere', () => {
    const { clock } = setup();
    send(clock, 90, 60, 1000);
    clock.checkMidi(10_000);
    expect(clock.status.getState()).toMatchObject({
      source: 'manual',
      health: 'manual',
      bpm: 120,
    });
  });

  it('marks beat 1 with a tap', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('midi', null));
    clock.tap(1250);
    expect(clock.position(1250) % 4).toBe(0);
  });

  it('says the tempo is steady once a whole window of ticks is heard, 4 beats, until a silence', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('midi', null));
    const gap = 60_000 / 128 / 24;
    const last = send(clock, 128, 24 * 4 - 1, 1000);
    expect(clock.status.getState()).toMatchObject({
      health: 'clock',
      steady: false,
    });
    clock.midi('tick', last + gap);
    expect(clock.status.getState()).toMatchObject({
      health: 'clock',
      steady: true,
    });
    clock.checkMidi(last + gap + 2500);
    expect(clock.status.getState()).toMatchObject({
      health: 'no-clock',
      steady: false,
    });
    clock.midi('tick', last + 10_000);
    expect(clock.status.getState()).toMatchObject({
      health: 'clock',
      steady: false,
    });
  });

  it('says MIDI clock at the first tick, and again at the first after a silence', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('midi', null));
    clock.midi('tick', 1000);
    expect(clock.status.getState().health).toBe('clock');
    clock.checkMidi(3500);
    expect(clock.status.getState().health).toBe('no-clock');
    clock.midi('tick', 4000);
    expect(clock.status.getState().health).toBe('clock');
  });
});

describe('the clock on Ableton Link', () => {
  it('starts with no session, then follows the session and counts its apps', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('link', null));
    expect(clock.status.getState()).toEqual({
      source: 'link',
      health: 'no-link',
      bpm: 120,
      confidence: null,
      apps: 0,
      steady: false,
    });
    clock.link({ peers: 2, tempo: 126, phase: 1.25 }, 1000);
    expect(clock.status.getState()).toMatchObject({
      health: 'link',
      bpm: 126,
      apps: 2,
    });
    expect(clock.position(1000) % 4).toBeCloseTo(1.25);
  });

  it('keeps its tempo when the other apps leave', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('link', null));
    clock.link({ peers: 1, tempo: 126, phase: 0 }, 1000);
    clock.link({ peers: 0, tempo: 120, phase: 0 }, 1010);
    expect(clock.status.getState()).toMatchObject({
      health: 'no-link',
      bpm: 126,
      apps: 0,
    });
    expect(clock.timing().bpm).toBeCloseTo(126);
  });

  it('tells a reading only when the tempo or the apps change', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('link', null));
    let told = 0;
    clock.status.subscribe(() => {
      told++;
    });
    for (const time of [1000, 1010, 1020, 1030]) {
      clock.link({ peers: 1, tempo: 126, phase: 0 }, time);
    }
    expect(told).toBe(1);
    clock.link({ peers: 2, tempo: 126, phase: 0 }, 1040);
    expect(told).toBe(2);
  });

  it('says Link is unavailable where the runtime has none', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('link', null));
    clock.link(null, 1000);
    expect(clock.status.getState().health).toBe('link-off');
  });

  it('ignores a tap while Link gives the place in the bar', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('link', null));
    clock.link({ peers: 1, tempo: 120, phase: 1 }, 1000);
    const before = clock.timing();
    clock.tap(1250);
    expect(clock.timing()).toBe(before);
  });

  it('marks beat 1 with a tap when alone', () => {
    const { store, clock } = setup();
    store.commit(setBeatSource('link', null));
    clock.tap(1250);
    expect(clock.position(1250) % 4).toBe(0);
  });

  it('hears no reading while the tempo comes from elsewhere', () => {
    const { clock } = setup();
    clock.link({ peers: 1, tempo: 90, phase: 0 }, 1000);
    expect(clock.status.getState()).toMatchObject({
      source: 'manual',
      health: 'manual',
      bpm: 120,
      apps: null,
    });
  });
});

describe('the status after a change', () => {
  const shown = {
    bpm: 126,
    source: 'link' as const,
    health: 'link' as const,
    confidence: null,
    apps: 2,
    steady: false,
  };
  const now = { source: 'link' as const, confidence: null };

  it('keeps what the change leaves out', () => {
    expect(
      nextStatus(shown, {
        ...now,
        health: undefined,
        bpm: undefined,
        apps: undefined,
        steady: undefined,
      }),
    ).toEqual(shown);
  });

  it('takes what the change gives, a null app count too', () => {
    expect(
      nextStatus(shown, {
        source: 'manual',
        confidence: null,
        health: 'manual',
        bpm: 100,
        apps: null,
        steady: undefined,
      }),
    ).toEqual({
      bpm: 100,
      source: 'manual',
      health: 'manual',
      confidence: null,
      apps: null,
      steady: false,
    });
  });

  it('is steady only while a MIDI clock is heard', () => {
    const heard = {
      ...shown,
      source: 'midi' as const,
      health: 'clock' as const,
    };
    const change = {
      source: 'midi' as const,
      confidence: null,
      bpm: undefined,
      apps: undefined,
    };
    const steady = nextStatus(heard, {
      ...change,
      health: undefined,
      steady: true,
    });
    expect(steady.steady).toBe(true);
    expect(
      nextStatus(steady, { ...change, health: undefined, steady: undefined })
        .steady,
    ).toBe(true);
    expect(
      nextStatus(steady, { ...change, health: undefined, steady: false })
        .steady,
    ).toBe(false);
    expect(
      nextStatus(steady, { ...change, health: 'no-clock', steady: undefined })
        .steady,
    ).toBe(false);
  });
});

describe('a lone tap', () => {
  it('changes nothing shown on a manual clock: a tempo needs two', () => {
    const { clock } = setup();
    let told = 0;
    clock.status.subscribe(() => {
      told += 1;
    });
    clock.tap(1000);
    expect(told).toBe(0);
    clock.tap(1500);
    expect(told).toBe(1);
  });
});
