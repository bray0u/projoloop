import { describe, expect, it } from 'vitest';
import {
  addAudioInput,
  setBeatSource,
  setCompensation,
} from '../../domain/audio-edits';
import type { AudioInputId } from '../../domain/definitions/audio';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import type { InputFrame } from './audio-runtime';
import { estimateBeat } from './beat-detect';
import {
  SILENT_AFTER_MS,
  createBeatFollower,
  firstKept,
  heardBeat,
  trustedBeat,
} from './beat-follower';
import { savedSettings, type DetectedBeat } from './clock-runtime';

const STEP = 512 / 48;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const main = store.getState().project.audioInputs[0]!.id;
  let listener: ((id: AudioInputId, frame: InputFrame) => void) | undefined;
  const followed: (DetectedBeat | undefined)[] = [];
  const confidence: number[] = [];
  let time = 0;
  const follower = createBeatFollower({
    settings: savedSettings(store),
    audio: {
      onFrame(next) {
        listener = next;
        return () => {
          listener = undefined;
        };
      },
    },
    clock: {
      follow: (detected, _time, heard) => {
        followed.push(detected);
        confidence.push(heard);
      },
    },
    now: () => time,
    every: () => () => undefined,
  });
  const play = (bpm: number, seconds: number, id: AudioInputId = main) => {
    const period = 60_000 / bpm;
    const end = time + seconds * 1000;
    for (; time < end; time += STEP) {
      const phase = time % period;
      const flux = phase < STEP ? 1 : 0;
      listener?.(id, { time, level: 0, low: 0, mid: 0, high: 0, flux });
    }
  };
  const noise = (seconds: number) => {
    let seed = 7;
    const end = time + seconds * 1000;
    for (; time < end; time += STEP) {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      const flux = seed / 2_147_483_648;
      listener?.(main, { time, level: 0, low: 0, mid: 0, high: 0, flux });
    }
  };
  const listen = (bpm: number, seconds: number) => {
    for (let s = 0; s < seconds * 4; s++) {
      play(bpm, 0.25);
      follower.detect();
    }
  };
  return {
    store,
    main,
    follower,
    followed,
    confidence,
    play,
    noise,
    listen,
    wait: (ms: number) => {
      time += ms;
    },
  };
}

describe('the beat a clock follows', () => {
  const estimate = { bpm: 127, beat: 900, confidence: 0.6 };

  it('is the estimate phase at the trusted tempo, when confident', () => {
    expect(trustedBeat(estimate, { trusted: 128, confident: true })).toEqual({
      bpm: 128,
      beat: 900,
    });
  });

  it('is none when unconfident, untrusted, or nothing was heard', () => {
    expect(trustedBeat(estimate, { trusted: 128, confident: false })).toBe(
      undefined,
    );
    expect(trustedBeat(estimate, { trusted: undefined, confident: true })).toBe(
      undefined,
    );
    expect(trustedBeat(undefined, { trusted: 128, confident: true })).toBe(
      undefined,
    );
  });
});

describe('the beat follower', () => {
  it('does nothing while the beat clock is manual', () => {
    const { listen, followed } = setup();
    listen(128, 8);
    expect(followed).toEqual([]);
  });

  it('locks onto the clicks of its input after they have qualified', () => {
    const { store, main, listen, followed } = setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    const last = followed.at(-1);
    expect(last?.bpm).toBeGreaterThan(126);
    expect(last?.bpm).toBeLessThan(130);
    expect(followed[0]).toBeUndefined();
  });

  it('ignores other inputs, and holds when its input goes silent', () => {
    const { store, main, play, follower, followed, wait } = setup();
    store.commit(setBeatSource('audio', main));
    play(128, 8, sequentialIds(70)() as AudioInputId);
    follower.detect();
    expect(followed.at(-1)).toBeUndefined();
    for (let s = 0; s < 40; s++) {
      play(128, 0.25);
      follower.detect();
    }
    expect(followed.at(-1)).toBeDefined();
    wait(1500);
    follower.detect();
    expect(followed.at(-1)).toBeUndefined();
  });

  it('starts its sound over after a gap, so no wrong tempo or phase gets through', () => {
    const { store, main, listen, followed, wait } = setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    wait(2000);
    const from = followed.length;
    listen(128, 15);
    const period = 60_000 / 128;
    for (const beat of followed.slice(from)) {
      if (!beat) continue;
      expect(beat.bpm).toBeGreaterThan(126);
      expect(beat.bpm).toBeLessThan(130);
      const phase = ((beat.beat % period) + period) % period;
      expect(Math.min(phase, period - phase)).toBeLessThan(20);
    }
  });

  it('tells the clock how confident each estimate is', () => {
    const { store, main, listen, confidence } = setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    expect(confidence.at(-1)).toBeGreaterThan(0.5);
    expect(confidence[0]).toBe(0);
  });

  it('holds on unconfident estimates instead of following their beat', () => {
    const { store, main, listen, noise, follower, followed, confidence } =
      setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    expect(followed.at(-1)).toBeDefined();
    noise(6);
    follower.detect();
    expect(confidence.at(-1)).toBeLessThan(0.2);
    expect(followed.at(-1)).toBeUndefined();
  });

  it('starts again when the clock listens to another input', () => {
    const { store, main, listen, followed } = setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    store.commit(setBeatSource('manual', null));
    store.commit(setBeatSource('audio', main));
    listen(128, 0.5);
    expect(followed.at(-1)).toBeUndefined();
  });

  it('starts its sound over when a frame comes SILENT_AFTER_MS after the last', () => {
    const { store, main, listen, play, wait, follower, confidence } = setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    wait(SILENT_AFTER_MS - STEP);
    play(128, 0.05);
    follower.detect();
    expect(confidence.at(-1)).toBe(0);
  });

  it('keeps its sound when another clock setting changes', () => {
    const { store, main, listen, followed } = setup();
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    store.commit(setCompensation(40));
    listen(128, 0.25);
    expect(followed.at(-1)).toBeDefined();
  });

  it('starts again when only the input changes', () => {
    const { store, main, listen, followed } = setup();
    const second = sequentialIds(50)() as AudioInputId;
    store.commit(addAudioInput(second));
    store.commit(setBeatSource('audio', main));
    listen(128, 10);
    store.commit(setBeatSource('audio', second));
    store.commit(setBeatSource('audio', main));
    listen(128, 0.5);
    expect(followed.at(-1)).toBeUndefined();
  });
});

describe('the beat heard in recent sound', () => {
  const times = Array.from({ length: 600 }, (_, index) => 1000 + index * 10);
  const strength = times.map((time) => (time % 500 === 0 ? 1 : 0));
  const last = times.at(-1)!;

  it('is timed by the step between its frames', () => {
    expect(heardBeat(strength, times, last)).toEqual(
      estimateBeat(strength, 10, last),
    );
    expect(heardBeat(strength, times, last)).toBeDefined();
  });

  it('is none SILENT_AFTER_MS after the last frame', () => {
    expect(heardBeat(strength, times, last + SILENT_AFTER_MS)).toBeUndefined();
  });

  it('keeps the times from the oldest one on', () => {
    expect(firstKept([0, 10, 20], 10)).toBe(1);
    expect(firstKept([0, 10, 20], 30)).toBe(3);
  });
});
