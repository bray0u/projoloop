import { describe, expect, it } from 'vitest';
import {
  addReaction,
  newReaction,
  removeReaction,
  setBeatSource,
  setCompensation,
  setReactionSetting,
} from '../../domain/audio-edits';
import {
  DELAY_MS_RANGE,
  type AudioInputId,
  type Reaction,
  type ReactionId,
} from '../../domain/definitions/audio';
import { addEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createSessionStore } from '../app/session-store';
import type { InputFrame } from './audio-runtime';
import { createGlobalClock } from './global-clock';
import {
  createReactionRuntime,
  remember,
  STALE,
  stepReaction,
  type InputHistory,
} from './reaction-runtime';

const rid = (n: number) =>
  `00000000-0000-4000-8000-${String(600 + n).padStart(12, '0')}` as ReactionId;

function setup() {
  const session = createSessionStore();
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const layer = project().scenes[0]!.layers[0]!;
  const main = project().audioInputs[0]!.id;
  let time = 1000;
  let frameListener:
    ((id: AudioInputId, frame: InputFrame) => void) | undefined;
  const sent: Record<string, number>[] = [];
  const ticks: (() => void)[] = [];
  let bpm = 120;
  const runtime = createReactionRuntime({
    store,
    session,
    audio: {
      onFrame(listener) {
        frameListener = listener;
        return () => {
          frameListener = undefined;
        };
      },
    },
    clock: { position: (t, delay = 0) => ((t - delay) * bpm) / 60_000 },
    client: { offsets: (offsets) => sent.push(offsets) },
    now: () => time,
    schedule(tick) {
      ticks.push(tick);
      return () => {
        ticks.splice(ticks.indexOf(tick), 1);
      };
    },
  });
  const react = (n: number, change: Partial<Reaction> = {}) => {
    store.commit(
      addReaction(layer.id, {
        ...newReaction(rid(n), { owner: layer.id, key: 'opacity' }, main),
        attack: 0,
        hold: 0,
        release: 100,
        ...change,
      }),
    );
  };
  const frame = (at: number, low: number, flux = 0) => {
    frameListener?.(main, {
      time: at,
      level: low,
      low,
      mid: 0,
      high: 0,
      flux,
    });
  };
  const opacityKey = `${layer.id}/opacity`;
  return {
    store,
    session,
    runtime,
    react,
    frame,
    sent,
    ticks,
    opacityKey,
    layer,
    at: (t: number) => {
      time = t;
    },
    setBpm: (value: number) => {
      bpm = value;
    },
    last: () => sent.at(-1),
  };
}

describe('the reaction runtime', () => {
  it('runs without a session: no trial to read or to stop hearing', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const runtime = createReactionRuntime({
      store,
      audio: { onFrame: () => () => undefined },
      clock: { position: () => 0 },
      client: { offsets: () => undefined },
      now: () => 0,
      schedule: () => () => undefined,
    });
    expect(runtime.tick()).toBe(false);
    expect(() => {
      runtime.dispose();
    }).not.toThrow();
  });

  it("runs a trial's reactions too, never saved: a hovered Hue shift turns", () => {
    const { session, layer, at, runtime, last, ticks } = setup();
    const tried = '00000000-0000-4000-8000-0000000000aa' as EffectId;
    at(1000);
    ticks.shift()?.();
    expect(ticks).toHaveLength(0);
    expect(last()).toBeUndefined();
    session.setTrial({
      edit: addEffect(layer.id, 'color.hue-shift', tried, sequentialIds(100)),
      modal: true,
    });
    expect(ticks).toHaveLength(1);
    at(1250);
    runtime.tick();
    const turning = Object.keys(last() ?? {});
    expect(turning.some((key) => key.startsWith(`${tried}/`))).toBe(true);
    session.setTrial(undefined);
    at(1500);
    runtime.tick();
    expect(Object.keys(last() ?? {})).toEqual([]);
  });

  it('follows an input band: up at once, then down over Release once the input stops', () => {
    const { react, frame, at, runtime, last, opacityKey } = setup();
    react(1, { depth: 1, direction: 'down', release: 1000 });
    at(990);
    runtime.tick();
    frame(1000, 0.8);
    at(1010);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(-0.8);
    at(1010 + STALE + 50);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(-0.8 + (STALE + 50) / 1000);
    at(3000);
    runtime.tick();
    expect(last()).toEqual({});
  });

  it('hears each frame in order, so a short hit between ticks still lifts it', () => {
    const { react, frame, at, runtime, last, opacityKey } = setup();
    react(1, { depth: 1, release: 1000 });
    at(990);
    runtime.tick();
    frame(1000, 0);
    frame(1005, 1);
    frame(1010, 0);
    at(1012);
    runtime.tick();
    expect(last()![opacityKey]).toBeGreaterThan(0.99);
  });

  it('waits its Delay before hearing a frame', () => {
    const { react, frame, at, runtime, last, opacityKey, store } = setup();
    react(1, { depth: 1, delay: 100 });
    frame(1000, 1);
    at(1050);
    runtime.tick();
    expect(last()?.[opacityKey]).toBeUndefined();
    frame(1100, 1);
    at(1120);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(1);
    store.commit(setReactionSetting(rid(1), 'delay', 0));
  });

  it('pulses on each beat of the clock, with no input', () => {
    const { react, at, runtime, last, opacityKey } = setup();
    react(1, { signal: 'beat', input: null, depth: 1, release: 200 });
    at(1400);
    runtime.tick();
    expect(last()?.[opacityKey]).toBeUndefined();
    at(1510);
    runtime.tick();
    expect(last()![opacityKey]).toBe(1);
    at(1610);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(0.5);
  });

  it('ramps once a bar, moved later by its Delay', () => {
    const { react, at, runtime, last, opacityKey, store } = setup();
    react(1, { signal: 'bar-ramp', input: null, depth: 1 });
    at(1000);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(0.5);
    store.commit(setReactionSetting(rid(1), 'delay', 500));
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(0.25);
  });

  it('drives a scene effect’s setting from a reaction saved on the scene', () => {
    const { store, at, runtime, last } = setup();
    const scene = store.getState().project.scenes[0]!;
    const glow = '00000000-0000-4000-8000-000000000700' as EffectId;
    expect(store.commit(addEffect(scene.id, 'color.adjustment', glow)).ok).toBe(
      true,
    );
    const added = store.commit(
      addReaction(scene.id, {
        ...newReaction(rid(9), { owner: glow, key: 'brightness' }, null),
        depth: 1,
        release: 200,
      }),
    );
    expect(added).toEqual({ ok: true });
    at(1400);
    runtime.tick();
    at(1510);
    runtime.tick();
    expect(last()?.[glow + '/brightness']).toBeGreaterThan(0);
  });

  it('pulses on onsets heard on its input', () => {
    const { react, frame, at, runtime, last, opacityKey } = setup();
    react(1, { signal: 'onset', depth: 0.5 });
    at(700);
    runtime.tick();
    for (let t = 800; t < 1000; t += 10) frame(t, 0, 0.001);
    frame(1000, 0.9, 0.08);
    at(1010);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(0.5);
  });

  it('adds up two reactions on one setting, and drops a removed one', () => {
    const { react, frame, at, runtime, last, opacityKey, store } = setup();
    react(1, { depth: 0.5 });
    react(2, { depth: 0.25, direction: 'down' });
    frame(1000, 1);
    at(1001);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(0.25);
    store.commit(removeReaction(rid(2)));
    frame(1002, 1);
    at(1003);
    runtime.tick();
    expect(last()![opacityKey]).toBeCloseTo(0.5);
  });

  it('ticks each display frame only while there are reactions, and sends offsets only when they change', () => {
    const { ticks, react, store, sent, runtime } = setup();
    ticks.shift()!();
    expect(ticks).toHaveLength(0);
    react(1);
    expect(ticks).toHaveLength(1);
    ticks.shift()!();
    expect(ticks).toHaveLength(1);
    runtime.tick();
    runtime.tick();
    expect(sent).toEqual([]);
    store.commit(removeReaction(rid(1)));
    ticks.shift()!();
    expect(ticks).toHaveLength(0);
    runtime.dispose();
  });
});

describe('a beat reaction with a Delay, on the Global Clock', () => {
  function run(compensation: number, delay: number) {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const main = store.getState().project.audioInputs[0]!.id;
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    let time = 1000;
    const clock = createGlobalClock({ store, now: () => time });
    store.commit(setBeatSource('audio', main));
    if (compensation) store.commit(setCompensation(compensation));
    const key = `${layer.id}/opacity`;
    let shown: number | undefined;
    const runtime = createReactionRuntime({
      store,
      audio: { onFrame: () => () => undefined },
      clock,
      client: {
        offsets: (offsets) => {
          shown = offsets[key];
        },
      },
      now: () => time,
      schedule: () => () => undefined,
    });
    store.commit(
      addReaction(layer.id, {
        ...newReaction(rid(1), { owner: layer.id, key: 'opacity' }, null),
        signal: 'beat',
        attack: 0,
        hold: 0,
        release: 100,
        depth: 1,
        delay,
      }),
    );
    const due = () =>
      Math.floor(clock.saved.position(time - delay - compensation));
    let bpm = 120;
    let wasFull = false;
    let lastDue = due();
    const pulses: number[] = [];
    const dues: number[] = [];
    for (; time < 30_000; time += 16) {
      if (time % 256 < 16) {
        bpm += 0.05;
        clock.saved.follow({ bpm, beat: 1000 }, time, 0.9);
      }
      runtime.tick();
      const full = shown === 1;
      if (full && !wasFull) pulses.push(time);
      wasFull = full;
      if (due() > lastDue) dues.push(time);
      lastDue = due();
    }
    clock.dispose();
    return { pulses, dues };
  }

  it.each([
    [0, 0],
    [40, 0],
    [0, 300],
    [40, 300],
  ])(
    'pulses on every beat, on time (compensation %i ms, Delay %i ms)',
    (compensation, delay) => {
      const { pulses, dues } = run(compensation, delay);
      expect(pulses.length).toBeGreaterThanOrEqual(59);
      const late = pulses
        .slice(-50)
        .map((time, i) => time - dues.slice(-50)[i]!);
      expect(Math.max(...late.map(Math.abs))).toBeLessThanOrEqual(16);
    },
  );
});

describe('one reaction stepped', () => {
  const main = 'input' as AudioInputId;
  const reaction = (change: Partial<Reaction>): Reaction => ({
    ...newReaction(rid(1), { owner: 'layer', key: 'opacity' }, main),
    attack: 0,
    hold: 0,
    release: 0,
    ...change,
  });
  const history = (frames: [number, number][], onsets: number[] = []) => ({
    frames: frames.map(([time, low]) => ({
      time,
      level: low,
      low,
      mid: 0,
      high: 0,
      flux: 0,
    })),
    onsets,
    pick: () => false,
  });
  const clock = { position: (time: number) => time / 1000 };

  it('takes the frame at the step time as the live one', () => {
    const low = reaction({ signal: 'low' });
    const heard = history([
      [990, 0.2],
      [1000, 0.8],
    ]);
    const now = stepReaction(undefined, low, heard, clock, 1000);
    expect(now.envelope.value).toBe(0.8);
    const later = stepReaction(now, low, heard, clock, 1000 + STALE);
    expect(later.envelope.value).toBe(0);
  });

  it('keeps a beat pulse rising over its Attack', () => {
    const beat = reaction({ signal: 'beat', attack: 100 });
    const before = stepReaction(undefined, beat, undefined, clock, 984);
    const crossed = stepReaction(before, beat, undefined, clock, 1000);
    expect(crossed.envelope.value).toBeCloseTo(0.16);
    const rising = stepReaction(crossed, beat, undefined, clock, 1050);
    expect(rising.envelope.value).toBeCloseTo(0.66);
  });

  it('pulses by the beat it kept, not by the clock read again: none missed, none doubled', () => {
    const beat = reaction({ signal: 'beat' });
    let shift = 0;
    const moved = { position: (time: number) => time / 1000 + shift };
    const before = stepReaction(undefined, beat, undefined, moved, 984);
    shift = 0.5;
    expect(
      stepReaction(before, beat, undefined, moved, 1000).envelope.value,
    ).toBe(1);
    shift = 0;
    const past = stepReaction(undefined, beat, undefined, moved, 1010);
    shift = -0.06;
    expect(
      stepReaction(past, beat, undefined, moved, 1100).envelope.value,
    ).toBe(0);
  });

  it('still holds a frame heard the largest Delay ago', () => {
    const heard: InputHistory = { frames: [], onsets: [], pick: () => false };
    const frame = (time: number) => ({
      time,
      level: 0.5,
      low: 0.5,
      mid: 0,
      high: 0,
      flux: 0,
    });
    remember(heard, frame(0));
    remember(heard, frame(DELAY_MS_RANGE.max));
    expect(heard.frames.map((entry) => entry.time)).toEqual([
      0,
      DELAY_MS_RANGE.max,
    ]);
  });

  it('pulses on the first beat after beat 0', () => {
    const beat = reaction({ signal: 'beat' });
    const start = stepReaction(undefined, beat, undefined, clock, 0);
    expect(
      stepReaction(start, beat, undefined, clock, 1000).envelope.value,
    ).toBe(1);
  });

  it('pulses once on an onset at the step time', () => {
    const onset = reaction({ signal: 'onset', release: 100 });
    const heard = history([], [1000]);
    const before = stepReaction(undefined, onset, heard, clock, 990);
    const pulsed = stepReaction(before, onset, heard, clock, 1000);
    expect(pulsed.envelope.value).toBe(1);
    const falling = stepReaction(pulsed, onset, heard, clock, 1050);
    expect(falling.envelope.value).toBeCloseTo(0.5);
  });

  describe('a Bar ramp', () => {
    const ramp = (change: Partial<Reaction> = {}) =>
      reaction({ signal: 'bar-ramp', input: null, ...change });
    const valueAt = (time: number, change: Partial<Reaction> = {}) =>
      stepReaction(undefined, ramp(change), undefined, clock, time).envelope
        .value;

    it('rises from 0 to 100% over each bar from bar 1, then starts again', () => {
      expect(valueAt(0)).toBe(0);
      expect(valueAt(1000)).toBe(0.25);
      expect(valueAt(3999)).toBeCloseTo(0.99975);
      expect(valueAt(4000)).toBe(0);
      expect(valueAt(-1000)).toBe(0.75);
    });

    it.each([
      [1, 0.25],
      [2, 0.625],
      [4, 0.3125],
      [8, 0.15625],
    ] as const)('lasts its Length of %i bars', (bars, value) => {
      expect(valueAt(5000, { bars })).toBe(value);
    });

    it('starts no pulse when it becomes a Beat reaction', () => {
      const ramped = stepReaction(undefined, ramp(), undefined, clock, 1500);
      const beat = ramp({ signal: 'beat', release: 100 });
      expect(
        stepReaction(ramped, beat, undefined, clock, 1600).envelope.value,
      ).toBeLessThan(0.5);
    });

    it('takes no Attack or Release: the ramp is already smooth', () => {
      const slow = { attack: 1000, release: 1000 };
      const near = stepReaction(undefined, ramp(slow), undefined, clock, 3900);
      expect(near.envelope.value).toBeCloseTo(0.975);
      expect(
        stepReaction(near, ramp(slow), undefined, clock, 4000).envelope.value,
      ).toBe(0);
    });
  });

  it('starts no pulse when a band reaction becomes a beat one', () => {
    const low = reaction({ signal: 'low' });
    const band = stepReaction(undefined, low, history([]), clock, 1000);
    const beat = { ...low, signal: 'beat' as const };
    expect(
      stepReaction(band, beat, undefined, clock, 1050).envelope.value,
    ).toBe(0);
  });
});
