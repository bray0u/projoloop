import { describe, expect, it } from 'vitest';
import {
  addAudioInput,
  deleteAudioInput,
  setAudioInputSetting,
} from '../../domain/audio-edits';
import type { AudioApi, AudioPairing } from '../../domain/bridge';
import type { AudioInputId } from '../../domain/definitions/audio';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import type { WorkletFrame } from './analysis';
import {
  createAudioRuntime,
  createClockMap,
  problemOf,
  type Capturer,
  type InputFrame,
} from './audio-runtime';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeApi(saved: Record<string, AudioPairing> = {}) {
  const pairs: [string, AudioPairing][] = [];
  const api: AudioApi = {
    audioPairings: (ids) =>
      Promise.resolve(
        Object.fromEntries(
          ids.flatMap((id) => (saved[id] ? [[id, saved[id]]] : [])),
        ),
      ),
    pairAudio: (id, pairing) => {
      pairs.push([id, pairing]);
      saved[id] = pairing;
      return Promise.resolve();
    },
  };
  return { api, pairs };
}

function fakeCapture(refuse?: Error) {
  const sinks: Parameters<Capturer>[2][] = [];
  const gains: number[] = [];
  let stopped = 0;
  const capture: Capturer = (pairing, gainDb, sink) => {
    if (refuse !== undefined) return Promise.reject(refuse);
    sinks.push(sink);
    gains.push(gainDb);
    return Promise.resolve({
      label: pairing.kind === 'system' ? 'System audio' : pairing.label,
      setGain: (db) => gains.push(db),
      stop: () => {
        stopped++;
      },
    });
  };
  return { capture, sinks, gains, stopped: () => stopped };
}

const frame = (time: number, db: number): WorkletFrame => ({
  time,
  level: db,
  low: db,
  mid: -60,
  high: -60,
  flux: 0.2,
});

function setup(options: { paired?: boolean; refuse?: Error } = {}) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const main = store.getState().project.audioInputs[0]!.id;
  const saved: Record<string, AudioPairing> = options.paired
    ? { [main]: { kind: 'system' } }
    : {};
  const { api, pairs } = fakeApi(saved);
  const fake = fakeCapture(options.refuse);
  let time = 5000;
  const audio = createAudioRuntime({
    store,
    api,
    capture: fake.capture,
    now: () => time,
  });
  const state = () => audio.states.getState()[main];
  return {
    store,
    audio,
    main,
    pairs,
    fake,
    state,
    at: (t: number) => {
      time = t;
    },
  };
}

describe('the audio runtime', () => {
  it('opens with each input paired or not, and captures nothing', async () => {
    const unpaired = setup();
    await settle();
    expect(unpaired.state()).toEqual({ state: 'unpaired' });
    const paired = setup({ paired: true });
    await settle();
    expect(paired.state()).toEqual({ state: 'stopped' });
    expect(paired.fake.sinks).toHaveLength(0);
  });

  it('pairs an input on this computer, then Start audio captures it at its gain', async () => {
    const { audio, main, pairs, fake, state, store } = setup();
    store.commit(setAudioInputSetting(main, 'gain', -6));
    await audio.pair(main, { kind: 'device', deviceId: 'd1', label: 'Mic' });
    expect(pairs).toEqual([
      [main, { kind: 'device', deviceId: 'd1', label: 'Mic' }],
    ]);
    expect(await audio.pairing(main)).toEqual({
      kind: 'device',
      deviceId: 'd1',
      label: 'Mic',
    });
    expect(state()).toEqual({ state: 'stopped' });
    await audio.startAll();
    expect(state()).toEqual({ state: 'capturing', label: 'Mic' });
    expect(fake.gains).toEqual([-6]);
    await audio.startAll();
    expect(fake.sinks).toHaveLength(1);
  });

  it('passes frames on, scaled 0 to 1 and on the performance clock', async () => {
    const { audio, main, fake, at } = setup({ paired: true });
    const seen: [AudioInputId, InputFrame][] = [];
    const stop = audio.onFrame((id, next) => seen.push([id, next]));
    await audio.startAll();
    at(5000);
    fake.sinks[0]!.frame(frame(2, -30));
    expect(seen).toEqual([
      [main, { time: 5000, level: 0.5, low: 0.5, mid: 0, high: 0, flux: 0.2 }],
    ]);
    at(5040);
    fake.sinks[0]!.frame(frame(2.01, 0));
    expect(seen[1]![1].time).toBeCloseTo(5010, 1);
    stop();
    fake.sinks[0]!.frame(frame(2.02, 0));
    expect(seen).toHaveLength(2);
  });

  it('follows a gain change while capturing, and stops a deleted input', async () => {
    const { audio, main, fake, store } = setup({ paired: true });
    store.commit(addAudioInput(sequentialIds(50)() as AudioInputId));
    await audio.startAll();
    store.commit(setAudioInputSetting(main, 'gain', 3));
    expect(fake.gains).toEqual([0, 3]);
    store.commit(deleteAudioInput(main));
    expect(fake.stopped()).toBe(1);
  });

  it('Stop audio stops capture and keeps the pairing', async () => {
    const { audio, fake, state } = setup({ paired: true });
    await audio.startAll();
    audio.stopAll();
    expect(fake.stopped()).toBe(1);
    expect(state()).toEqual({ state: 'stopped' });
  });

  it('starts and stops one input, leaving the others as they are', async () => {
    const { audio, main, fake, state, store } = setup({ paired: true });
    const second = sequentialIds(50)() as AudioInputId;
    store.commit(addAudioInput(second));
    await audio.pair(second, { kind: 'device', deviceId: 'd1', label: 'Mic' });
    const other = () => audio.states.getState()[second];
    await audio.start(second);
    expect(other()).toEqual({ state: 'capturing', label: 'Mic' });
    expect(state()).toEqual({ state: 'stopped' });
    await audio.start(second);
    expect(fake.sinks).toHaveLength(1);
    await audio.start(main);
    audio.stop(second);
    expect(other()).toEqual({ state: 'stopped' });
    expect(state()).toEqual({ state: 'capturing', label: 'System audio' });
    expect(fake.stopped()).toBe(1);
    audio.stop(second);
    expect(fake.stopped()).toBe(1);
  });

  it('starts nothing for an input that is not paired', async () => {
    const { audio, main, fake, state } = setup();
    await audio.start(main);
    expect(fake.sinks).toHaveLength(0);
    expect(state()).toEqual({ state: 'unpaired' });
  });

  it('a new pairing stops capture, to take effect on the next start', async () => {
    const { audio, main, fake, state } = setup({ paired: true });
    await audio.startAll();
    await audio.pair(main, { kind: 'device', deviceId: 'd2', label: 'Line' });
    expect(fake.stopped()).toBe(1);
    expect(state()).toEqual({ state: 'stopped' });
  });

  it('names a refused, missing, or ended capture', async () => {
    const refused = setup({
      paired: true,
      refuse: new DOMException('no', 'NotAllowedError'),
    });
    await refused.audio.startAll();
    expect(refused.state()).toEqual({ state: 'failed', problem: 'permission' });
    const ended = setup({ paired: true });
    await ended.audio.startAll();
    ended.fake.sinks[0]!.ended();
    expect(ended.state()).toEqual({ state: 'failed', problem: 'disconnected' });
  });

  it('stops everything when the project closes, and a late start is stopped too', async () => {
    const { audio, fake } = setup({ paired: true });
    await audio.startAll();
    audio.dispose();
    expect(fake.stopped()).toBe(1);
    const late = setup({ paired: true });
    const starting = late.audio.startAll();
    late.audio.dispose();
    await starting;
    expect(late.fake.stopped()).toBe(1);
  });

  it('shows no state change once the project closes', async () => {
    const late = setup({ paired: true });
    const starting = late.audio.startAll();
    late.audio.dispose();
    const before = late.state();
    await starting;
    expect(late.state()).toEqual(before);
  });

  it('follows the gain of the input changed only', async () => {
    const { audio, main, fake, store } = setup({ paired: true });
    const second = sequentialIds(50)() as AudioInputId;
    store.commit(addAudioInput(second));
    store.commit(setAudioInputSetting(second, 'gain', -6));
    await audio.pair(second, { kind: 'device', deviceId: 'd1', label: 'Mic' });
    await audio.startAll();
    store.commit(setAudioInputSetting(main, 'gain', 3));
    expect(fake.gains.slice(2)).toEqual([3]);
  });

  it('starts an ended capture again', async () => {
    const { audio, fake, state } = setup({ paired: true });
    await audio.startAll();
    fake.sinks[0]!.ended();
    await audio.startAll();
    expect(fake.sinks).toHaveLength(2);
    expect(state()).toEqual({ state: 'capturing', label: 'System audio' });
  });
});

describe('a capture still starting', () => {
  function slow() {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const main = store.getState().project.audioInputs[0]!.id;
    const { api } = fakeApi({ [main]: { kind: 'system' } });
    const opens: (() => void)[] = [];
    let stopped = 0;
    const capture: Capturer = () =>
      new Promise((resolve) => {
        opens.push(() => {
          resolve({
            label: 'System audio',
            setGain: () => undefined,
            stop: () => {
              stopped++;
            },
          });
        });
      });
    const audio = createAudioRuntime({ store, api, capture, now: () => 0 });
    const state = () => audio.states.getState()[main];
    const starting = async () => {
      const done = audio.start(main);
      while (opens.length === 0) await settle();
      return { done };
    };
    const open = () => {
      opens.shift()?.();
    };
    return {
      store,
      audio,
      main,
      state,
      starting,
      open,
      stopped: () => stopped,
      opens,
    };
  }

  it('Stop while starting stops it when it opens', async () => {
    const { audio, main, state, starting, open, stopped } = slow();
    const { done } = await starting();
    expect(state()).toEqual({ state: 'starting' });
    audio.stop(main);
    expect(state()).toEqual({ state: 'stopped' });
    open();
    await done;
    expect(stopped()).toBe(1);
    expect(state()).toEqual({ state: 'stopped' });
  });

  it('a new pairing while starting stops it when it opens', async () => {
    const { audio, main, starting, open, stopped } = slow();
    const { done } = await starting();
    await audio.pair(main, { kind: 'system' });
    open();
    await done;
    expect(stopped()).toBe(1);
  });

  it('a deleted input stops when it opens', async () => {
    const { store, main, starting, open, stopped } = slow();
    const { done } = await starting();
    store.commit(deleteAudioInput(main));
    open();
    await done;
    expect(stopped()).toBe(1);
  });

  it('a second Start while starting opens nothing more', async () => {
    const { audio, starting, open, opens, state } = slow();
    const { done } = await starting();
    const again = audio.startAll();
    await settle();
    expect(opens).toHaveLength(1);
    open();
    await Promise.all([done, again]);
    expect(state()).toEqual({ state: 'capturing', label: 'System audio' });
  });
});

describe('capture problems', () => {
  it('sorts refusals, missing sources, and unsupported sources', () => {
    expect(problemOf(new DOMException('', 'NotAllowedError'))).toBe(
      'permission',
    );
    expect(problemOf(new DOMException('', 'SecurityError'))).toBe('permission');
    expect(problemOf(new DOMException('', 'NotSupportedError'))).toBe(
      'unsupported',
    );
    expect(problemOf(new DOMException('', 'NotFoundError'))).toBe(
      'unavailable',
    );
    expect(problemOf(new Error('x'))).toBe('unavailable');
  });
});

describe('the clock map', () => {
  it('keeps the smallest delay, and lets it grow slowly for drift', () => {
    const map = createClockMap(0.5);
    expect(map(1, 1100)).toBe(1100);
    expect(map(2, 2150)).toBe(2100.5);
    expect(map(3, 3090)).toBe(3090);
  });
});

describe('the audio runtime on the page clock', () => {
  it('stamps frames with the page clock when no clock is given', async () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const main = store.getState().project.audioInputs[0]!.id;
    const fake = fakeCapture();
    const audio = createAudioRuntime({
      store,
      api: fakeApi({ [main]: { kind: 'system' } }).api,
      capture: fake.capture,
    });
    const times: number[] = [];
    audio.onFrame((_id, frame) => times.push(frame.time));
    await audio.startAll();
    const before = performance.now();
    fake.sinks[0]!.frame(frame(0, -30));
    expect(times[0]).toBeGreaterThanOrEqual(before);
    audio.dispose();
  });
});
