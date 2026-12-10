import { describe, expect, it } from 'vitest';
import { beatPosition } from './beat-clock';
import {
  afterClockMessage,
  clockMessage,
  firstMidiFollow,
  MIDI_SILENCE,
  silentNow,
  TICKS_PER_BEAT,
} from './midi-clock';

function ticks(bpm: number, count: number, start = 1000, jitter = 0) {
  const gap = 60_000 / bpm / TICKS_PER_BEAT;
  const moves = [0.3, -0.8, 1, -0.4, 0.7, -1, 0.1, -0.2];
  return Array.from(
    { length: count },
    (_, index) => start + index * gap + jitter * moves[index % moves.length]!,
  );
}

function follow(times: number[], startFirst = false) {
  let state = firstMidiFollow({ bpm: 100, anchor: 0 });
  if (startFirst) state = afterClockMessage(state, 'start', times[0]! - 1);
  const shown: number[] = [];
  for (const time of times) {
    state = afterClockMessage(state, 'tick', time);
    shown.push(state.bpm);
  }
  return { state, shown };
}

describe('MIDI clock messages', () => {
  it('reads clock, start, continue and stop, and nothing else', () => {
    expect(clockMessage(0xf8)).toBe('tick');
    expect(clockMessage(0xfa)).toBe('start');
    expect(clockMessage(0xfb)).toBe('continue');
    expect(clockMessage(0xfc)).toBe('stop');
    expect(clockMessage(0x90)).toBeUndefined();
    expect(clockMessage(0xfe)).toBeUndefined();
  });
});

describe('the tempo from MIDI clock', () => {
  it('finds 120 BPM from even ticks', () => {
    const { state } = follow(ticks(120, 200));
    expect(state.bpm).toBeCloseTo(120, 6);
    expect(state.receiving).toBe(true);
  });

  it('keeps the shown tempo within 0.1 BPM of 120 with ticks 1 ms off', () => {
    const { shown } = follow(ticks(120, 24 * 16, 1000, 1));
    for (const bpm of shown.slice(TICKS_PER_BEAT * 2)) {
      expect(Math.abs(bpm - 120)).toBeLessThan(0.1);
    }
  });

  it('changes the clock only on whole beats, so it does not move 24 times a beat', () => {
    let state = firstMidiFollow({ bpm: 100, anchor: 0 });
    const times = ticks(120, 60);
    const changes = new Set<unknown>();
    for (const time of times) {
      state = afterClockMessage(state, 'tick', time);
      changes.add(state.clock);
    }
    expect(changes.size).toBeLessThanOrEqual(4);
  });

  it('puts the tick after Start on beat 1 of a bar', () => {
    const times = ticks(120, 24 * 4 + 1, 5000);
    const { state } = follow(times, true);
    const position = beatPosition(state.clock, times.at(-1)!);
    const offBar = position - Math.round(position / 4) * 4;
    expect(Math.abs(offBar)).toBeLessThan(0.05);
  });

  it('goes on from where it was after Continue', () => {
    const times = ticks(120, 48);
    let { state } = follow(times);
    const before = state.clock;
    state = afterClockMessage(state, 'continue', times.at(-1)! + 5);
    expect(state.clock).toBe(before);
  });

  it('keeps running at the last tempo after Stop', () => {
    const times = ticks(120, 48);
    let { state } = follow(times);
    state = afterClockMessage(state, 'stop', times.at(-1)! + 5);
    expect(state.bpm).toBeCloseTo(120, 6);
    expect(state.clock.bpm).toBeGreaterThan(110);
  });

  it('says no MIDI clock 2 s after the last tick, and keeps the tempo', () => {
    const times = ticks(120, 48);
    const { state } = follow(times);
    const last = times.at(-1)!;
    expect(silentNow(state, last + MIDI_SILENCE)).toBe(state);
    const silent = silentNow(state, last + MIDI_SILENCE + 1);
    expect(silent.receiving).toBe(false);
    expect(silent.bpm).toBeCloseTo(120, 6);
    expect(silent.clock).toBe(state.clock);
    expect(silentNow(silent, last + MIDI_SILENCE * 3)).toBe(silent);
  });

  it('starts silent, at the tempo it had, with no ticks, Start, or lock', () => {
    const clock = { bpm: 128, anchor: 0 };
    expect(firstMidiFollow(clock)).toEqual({
      clock,
      bpm: 128,
      receiving: false,
      times: [],
      count: 0,
      top: false,
      locked: false,
    });
  });

  it('leaves the clock where it was on the first tick without Start', () => {
    const state = firstMidiFollow({ bpm: 100, anchor: 0 });
    expect(afterClockMessage(state, 'tick', 1000).clock).toBe(state.clock);
  });

  it('has no tempo before a whole beat of ticks', () => {
    expect(follow(ticks(120, TICKS_PER_BEAT)).state.bpm).toBe(100);
    expect(follow(ticks(120, TICKS_PER_BEAT + 1)).state.bpm).toBeCloseTo(
      120,
      6,
    );
  });

  it('follows a change of tempo, however long it has run', () => {
    const slow = ticks(120, TICKS_PER_BEAT * 8);
    const fast = ticks(125, TICKS_PER_BEAT * 8, slow.at(-1)! + 20);
    expect(follow([...slow, ...fast]).state.bpm).toBeCloseTo(125, 6);
  });

  it('moves the clock on each beat tick: the 24th after the first, after Start, and every 24th', () => {
    const times = ticks(120, 120);
    let state = firstMidiFollow({ bpm: 100, anchor: 0 });
    const moved: number[] = [];
    times.forEach((time, index) => {
      if (index === 60) state = afterClockMessage(state, 'start', time - 1);
      const was = state.clock;
      state = afterClockMessage(state, 'tick', time);
      if (state.clock !== was) moved.push(index);
    });
    expect(moved).toEqual([24, 48, 60, 84, 108]);
  });

  it('stays on the bar with ticks 1 ms off: a pull, never a jump of a beat', () => {
    const times = ticks(120, 24 * 16 + 1, 5000, 1);
    const { state } = follow(times, true);
    const position = beatPosition(state.clock, times.at(-1)!);
    const offBar = position - Math.round(position / 4) * 4;
    expect(Math.abs(offBar)).toBeLessThan(0.05);
  });

  it('counts a tick exactly 2 s after the last, and starts over after more', () => {
    const { state } = follow(ticks(120, 48));
    const last = state.times.at(-1)!;
    const kept = afterClockMessage(state, 'tick', last + MIDI_SILENCE);
    expect(kept.times).toHaveLength(state.times.length + 1);
    const over = afterClockMessage(state, 'tick', last + MIDI_SILENCE + 1);
    expect(over.times).toEqual([last + MIDI_SILENCE + 1]);
  });

  it('keeps a tick at the same time as the last, and starts over on one before it', () => {
    const { state } = follow(ticks(120, 48));
    const last = state.times.at(-1)!;
    expect(afterClockMessage(state, 'tick', last).times).toHaveLength(
      state.times.length + 1,
    );
    expect(afterClockMessage(state, 'tick', last - 1).times).toEqual([
      last - 1,
    ]);
  });

  it('starts counting again after a gap, so an old tick does not bend the tempo', () => {
    const early = ticks(90, 48, 0);
    const late = ticks(120, 48, 60_000);
    const { state } = follow([...early, ...late]);
    expect(state.bpm).toBeCloseTo(120, 6);
  });
});
