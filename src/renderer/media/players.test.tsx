import { WHOLE_FILE, type VideoTiming } from './play-window';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
  type MockInstance,
} from 'vitest';
import type { EntryId, MediaId } from '../../domain/definitions/media';
import type { SourceId } from '../../domain/project';
import type { ScreenOptions, ScreenSurface } from '../../domain/bridge';
import type { TimeOffset } from '../../domain/definitions/link';
import { ASSUMED_RATE, SETTLE_MS, STEP_MS, type Leader } from './follow';
import type { PlayableMedia } from './player-specs';
import {
  createPlayer,
  entryPlayer,
  TIMING_MS,
  type PlayerHost,
  type PlayerSink,
  type PlayerStatus,
} from './players';

const image = (url: string | null = 'media://a.gif'): PlayableMedia => ({
  id: 'm1' as MediaId,
  kind: 'image',
  url,
});
const video = (url: string | null = 'media://a.mp4'): PlayableMedia => ({
  id: 'm2' as MediaId,
  kind: 'video',
  url,
});
const sourceId = 's1' as SourceId;

function recordingSink() {
  const statuses: PlayerStatus[] = [];
  const frames: unknown[] = [];
  let clears = 0;
  const sink: PlayerSink = {
    frame: (frame) => frames.push(frame),
    clear: () => {
      clears += 1;
    },
    status: (status) => statuses.push(status),
    mix: () => undefined,
  };
  return {
    sink,
    statuses,
    frames,
    clears: () => clears,
    last: () => statuses.at(-1),
  };
}

const ticks = new Set<() => void>();

const step = () => {
  for (const tick of [...ticks]) tick();
};

beforeEach(() => {
  ticks.clear();
});

function host(paired?: string) {
  const pairs: [string, string, string][] = [];
  let pairing = paired;
  const value: PlayerHost = {
    elements: document.createElement('div'),
    beats: () => 0,
    frames(tick) {
      ticks.add(tick);
      return () => {
        ticks.delete(tick);
      };
    },
    bpm: () => 120,
    drawText: () => Promise.reject(new Error('no canvas')),
    following: () => undefined,
    timing: () => () => WHOLE_FILE,
    camera: {
      pairing: () => Promise.resolve(pairing),
      pair(id, deviceId, label) {
        pairing = deviceId;
        pairs.push([id, deviceId, label]);
        return Promise.resolve();
      },
    },
    screen: {
      pick: () => undefined,
      open: () => Promise.reject(new Error('no screen')),
    },
  };
  return { host: value, pairs };
}

let play: MockInstance<HTMLMediaElement['play']>;

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('image player', () => {
  let frameDurationsMicros: number[];
  let supported: boolean;
  let failAt: number | undefined;
  let closed: number;
  let framesClosed: number;
  let created: number;
  let whenComplete: () => Promise<void>;

  function stubDecoding(response: Partial<Response> = {}) {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          body: {},
          headers: new Headers({ 'content-type': 'image/gif' }),
          ...response,
        }),
      ),
    );
    vi.stubGlobal(
      'ImageDecoder',
      class {
        static isTypeSupported = () => Promise.resolve(supported);
        completed = whenComplete();
        constructor() {
          created += 1;
        }
        tracks = {
          selectedTrack: { frameCount: frameDurationsMicros.length },
        };
        decode({ frameIndex }: { frameIndex: number }) {
          if (frameIndex === failAt) return Promise.reject(new Error('bad'));
          return Promise.resolve({
            image: {
              index: frameIndex,
              duration: frameDurationsMicros[frameIndex],
              close: () => {
                framesClosed += 1;
              },
            },
          });
        }
        close() {
          closed += 1;
        }
      },
    );
  }

  function closedDecoderRefuses() {
    failAt = 0;
  }

  beforeEach(() => {
    frameDurationsMicros = [100_000];
    supported = true;
    failAt = undefined;
    closed = 0;
    framesClosed = 0;
    created = 0;
    whenComplete = () => Promise.resolve();
  });

  it('closes every decoder it made, even when disposed while fetching', async () => {
    let answer: (() => void) | undefined;
    stubDecoding();
    const fetched = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(
      (...args) =>
        new Promise((resolve) => {
          answer = () => {
            resolve(fetched(...args));
          };
        }),
    );
    const player = createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      recordingSink().sink,
    );
    await settle();
    player.dispose();
    answer?.();
    await settle();
    expect(closed).toBe(created);
  });

  it('shows a still once, with no transport', async () => {
    stubDecoding();
    const { sink, frames: shown, statuses } = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    expect(statuses).toEqual([
      { readiness: 'loading', detail: 'checking' },
      { readiness: 'ready', picture: 'still' },
    ]);
    expect(shown).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown).toHaveLength(1);
  });

  it('says why a file can not show', async () => {
    const run = async (media: PlayableMedia) => {
      const record = recordingSink();
      createPlayer(
        { kind: 'image', sourceId, media, end: 'hold' },
        host().host,
        record.sink,
      );
      await settle();
      return record.last();
    };
    stubDecoding();
    expect(await run(image(null))).toEqual({
      readiness: 'failed',
      detail: 'missing',
    });
    stubDecoding({ ok: false });
    expect(await run(image())).toEqual({
      readiness: 'failed',
      detail: 'missing',
    });
    supported = false;
    stubDecoding();
    expect(await run(image())).toEqual({
      readiness: 'unavailable',
      detail: 'format',
    });
    supported = true;
    failAt = 0;
    expect(await run(image())).toEqual({
      readiness: 'failed',
      detail: 'invalid',
    });
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect(await run(image())).toEqual({
      readiness: 'failed',
      detail: 'missing',
    });
  });

  it('plays an animation frame by frame, then holds the last one', async () => {
    frameDurationsMicros = [50_000, 50_000, 50_000];
    stubDecoding();
    const { sink, frames: shown, last } = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    expect(last()).toEqual({
      readiness: 'ready',
      picture: 'animated',
      transport: 'playing',
    });
    await vi.advanceTimersByTimeAsync(50);
    await vi.advanceTimersByTimeAsync(50);
    expect(shown.map((frame) => (frame as { index: number }).index)).toEqual([
      0, 1, 2,
    ]);
    await vi.advanceTimersByTimeAsync(50);
    expect(last()).toMatchObject({ transport: 'ended' });
    expect(shown).toHaveLength(3);
  });

  it('repeats, or clears at the end', async () => {
    frameDurationsMicros = [50_000, 50_000];
    stubDecoding();
    const repeat = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'repeat' },
      host().host,
      repeat.sink,
    );
    await settle();
    await vi.advanceTimersByTimeAsync(100);
    expect(
      repeat.frames.map((frame) => (frame as { index: number }).index),
    ).toEqual([0, 1, 0]);

    const clear = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'clear' },
      host().host,
      clear.sink,
    );
    await settle();
    await vi.advanceTimersByTimeAsync(100);
    expect(clear.clears()).toBe(1);
    expect(clear.last()).toMatchObject({ transport: 'ended' });
  });

  it('pauses, plays on, and restarts an animation', async () => {
    frameDurationsMicros = [50_000, 50_000, 50_000];
    stubDecoding();
    const { sink, frames: shown, last } = recordingSink();
    const player = createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    player.command('pause');
    expect(last()).toMatchObject({ transport: 'paused' });
    await vi.advanceTimersByTimeAsync(500);
    expect(shown).toHaveLength(1);
    player.command('play');
    await settle();
    expect(shown).toHaveLength(2);
    player.command('restart');
    await settle();
    expect((shown.at(-1) as { index: number }).index).toBe(0);
    expect(last()).toMatchObject({ transport: 'playing' });
  });

  it('names the format unavailable when the runtime has no image decoder', async () => {
    stubDecoding();
    vi.stubGlobal('ImageDecoder', undefined);
    const { sink, last } = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    expect(last()).toEqual({ readiness: 'unavailable', detail: 'format' });
  });

  it('names an animation the runtime can only start', async () => {
    frameDurationsMicros = [50_000, 50_000];
    failAt = 1;
    stubDecoding();
    const { sink, last } = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    await vi.advanceTimersByTimeAsync(50);
    expect(last()).toEqual({ readiness: 'unavailable', detail: 'animation' });
  });

  it('names a file the decoder can not read as invalid', async () => {
    whenComplete = () => Promise.reject(new Error('corrupt'));
    stubDecoding();
    const { sink, last } = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    expect(last()).toEqual({ readiness: 'failed', detail: 'invalid' });
  });

  it('shows nothing and says nothing once disposed while loading', async () => {
    let finish: (() => void) | undefined;
    let fail: ((error: Error) => void) | undefined;
    whenComplete = () =>
      new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
    stubDecoding();
    const read = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      read.sink,
    ).dispose();
    await settle();
    finish?.();
    await settle();
    expect(read.frames).toHaveLength(0);

    const broken = recordingSink();
    createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      broken.sink,
    ).dispose();
    await settle();
    fail?.(new Error('corrupt'));
    await settle();
    expect(broken.last()).toEqual({ readiness: 'loading', detail: 'checking' });
  });

  it('closes a frame decoded after it was disposed, unshown', async () => {
    frameDurationsMicros = [50_000, 50_000];
    stubDecoding();
    const { sink, frames: shown } = recordingSink();
    const player = createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'repeat' },
      host().host,
      sink,
    );
    await settle();
    vi.advanceTimersByTime(50);
    player.dispose();
    await settle();
    expect(shown).toHaveLength(1);
    expect(framesClosed).toBe(1);
  });

  it('plays a playlist of images', async () => {
    stubDecoding();
    const { sink, statuses } = recordingSink();
    const player = createPlayer(
      {
        kind: 'playlist',
        sourceId,
        entries: [{ id: 'e1' as EntryId, media: image(), seconds: 5 }],
        advance: 'sequential',
        repeat: true,
        final: 'hold',
        timing: {
          changeEvery: 'entry',
          changeCount: 1,
          transition: 'instant',
          transitionBeats: 1,
        },
      },
      host().host,
      sink,
    );
    await settle();
    expect(statuses.at(-1)).toMatchObject({
      readiness: 'ready',
      entry: { index: 0, count: 1 },
    });
    player.dispose();
  });

  it('stops and closes the decoder on dispose', async () => {
    frameDurationsMicros = [50_000, 50_000];
    stubDecoding();
    const { sink, frames: shown } = recordingSink();
    const player = createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'repeat' },
      host().host,
      sink,
    );
    await settle();
    player.dispose();
    await vi.advanceTimersByTimeAsync(500);
    expect(shown).toHaveLength(1);
    expect(closed).toBe(1);
  });

  it('ignores commands for a still', async () => {
    stubDecoding();
    const { sink, statuses } = recordingSink();
    const player = createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'hold' },
      host().host,
      sink,
    );
    await settle();
    const count = statuses.length;
    player.command('pause');
    expect(statuses).toHaveLength(count);
  });

  it('sends nothing once disposed, even on a later Restart', async () => {
    frameDurationsMicros = [50_000, 50_000];
    stubDecoding();
    const { sink, statuses } = recordingSink();
    const player = createPlayer(
      { kind: 'image', sourceId, media: image(), end: 'repeat' },
      host().host,
      sink,
    );
    await settle();
    player.dispose();
    const count = statuses.length;
    closedDecoderRefuses();
    player.command('restart');
    await settle();
    expect(statuses).toHaveLength(count);
  });

  describe('as a playlist entry', () => {
    it('lets an animation play out instead of its seconds', async () => {
      frameDurationsMicros = [3_000_000, 3_000_000];
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 1,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(2000);
      expect(onEnded).not.toHaveBeenCalled();
    });

    it('keeps a still paused before it was known as one', async () => {
      let complete: () => void = () => undefined;
      whenComplete = () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        });
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 1,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      entry.command('pause');
      complete();
      await vi.advanceTimersByTimeAsync(5000);
      expect(onEnded).not.toHaveBeenCalled();
    });

    it('shows and closes a timed still, which has no seconds to count', async () => {
      stubDecoding();
      const { sink, last } = recordingSink();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 1,
        timed: true,
        sink,
        onEnded: vi.fn(),
      });
      await settle();
      expect(last()).toMatchObject({ picture: 'still' });
      expect(() => {
        entry.dispose();
      }).not.toThrow();
    });

    it('waits to be shown, then ends a still after its seconds', async () => {
      stubDecoding();
      const { sink } = recordingSink();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 2,
        timed: false,
        sink,
        onEnded,
      });
      await settle();
      await vi.advanceTimersByTimeAsync(5000);
      expect(onEnded).not.toHaveBeenCalled();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(1999);
      expect(onEnded).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onEnded).toHaveBeenCalledOnce();
    });

    it('holds a still through Pause, then shows it for the time it had left', async () => {
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 2,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(500);
      entry.command('pause');
      await vi.advanceTimersByTimeAsync(5000);
      expect(onEnded).not.toHaveBeenCalled();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(1499);
      expect(onEnded).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onEnded).toHaveBeenCalledOnce();
    });

    it('shows a still for its whole time again on Restart', async () => {
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 2,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(1500);
      entry.command('restart');
      await vi.advanceTimersByTimeAsync(1999);
      expect(onEnded).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onEnded).toHaveBeenCalledOnce();
    });

    it('plays an animation told to play before it decoded, each frame its time', async () => {
      frameDurationsMicros = [50_000, 50_000];
      let decoded: (() => void) | undefined;
      whenComplete = () =>
        new Promise((resolve) => {
          decoded = resolve;
        });
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 9,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      decoded?.();
      await settle();
      await vi.advanceTimersByTimeAsync(99);
      expect(onEnded).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onEnded).toHaveBeenCalledOnce();
    });

    it('gives the first frame of an animation loaded ahead its time', async () => {
      frameDurationsMicros = [50_000, 50_000];
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 9,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(99);
      expect(onEnded).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onEnded).toHaveBeenCalledOnce();
    });

    it('never ends a timed still, and stops its timer on dispose', async () => {
      stubDecoding();
      const timed = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 1,
        timed: true,
        sink: recordingSink().sink,
        onEnded: timed,
      });
      entry.command('play');
      await vi.advanceTimersByTimeAsync(5000);
      expect(timed).not.toHaveBeenCalled();

      const once = vi.fn();
      const shown = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 1,
        timed: false,
        sink: recordingSink().sink,
        onEnded: once,
      });
      shown.command('play');
      await settle();
      shown.dispose();
      await vi.advanceTimersByTimeAsync(5000);
      expect(once).not.toHaveBeenCalled();
    });

    it('hands an animation to the playlist at its end', async () => {
      frameDurationsMicros = [50_000, 50_000];
      stubDecoding();
      const onEnded = vi.fn();
      const entry = entryPlayer(host().host, {
        entry: 'e1' as EntryId,
        media: image(),
        seconds: 9,
        timed: false,
        sink: recordingSink().sink,
        onEnded,
      });
      await settle();
      entry.command('play');
      await vi.advanceTimersByTimeAsync(100);
      expect(onEnded).toHaveBeenCalledOnce();
    });
  });
});

const MICROS_A_SECOND = 1_000_000;

const onScreen = { presented: 0, mediaTime: 0 };

function stubVideoFrames(error: () => Error | undefined = () => undefined) {
  onScreen.presented = 0;
  onScreen.mediaTime = 0;
  const closed: number[] = [];
  vi.stubGlobal(
    'VideoFrame',
    vi.fn(function frame() {
      const fault = error();
      if (fault) throw fault;
      const timestamp = Math.round(onScreen.mediaTime * MICROS_A_SECOND);
      return {
        timestamp,
        close: () => closed.push(timestamp),
      };
    }),
  );
  (HTMLMediaElement.prototype as unknown as Record<string, unknown>)[
    'getVideoPlaybackQuality'
  ] = () => ({
    totalVideoFrames: onScreen.presented + 2,
    droppedVideoFrames: 2,
  });
  return closed;
}

const shows = (mediaTime: number, presented = onScreen.presented + 1) => {
  onScreen.presented = presented;
  onScreen.mediaTime = mediaTime;
  step();
};

describe('video player', () => {
  let frameError: Error | undefined;
  let closed: number[];

  beforeEach(() => {
    frameError = undefined;
    closed = stubVideoFrames(() => frameError);
    play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(
      () => undefined,
    );
  });

  function start(end: 'hold' | 'repeat' | 'clear' = 'hold', media = video()) {
    const record = recordingSink();
    const { host: value } = host();
    const player = createPlayer(
      { kind: 'video', sourceId, media, end },
      value,
      record.sink,
    );
    const element = value.elements.querySelector('video');
    if (!element) throw new Error('no video');
    return { ...record, player, element, elements: value.elements };
  }

  const says = (element: HTMLVideoElement, values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      Object.defineProperty(element, name, {
        value,
        configurable: true,
        writable: true,
      });
    }
  };

  describe('as the original of a shifted layer', () => {
    beforeEach(() => {
      vi.useFakeTimers({
        toFake: ['performance', 'setInterval', 'clearInterval'],
      });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('says where it is: its last frame’s place, moved on to now', () => {
      const { player, element } = start('repeat');
      says(element, { readyState: 4, paused: false, duration: 60 });
      expect(player.place?.()).toBeUndefined();
      shows(10);
      vi.advanceTimersByTime(500);
      expect(player.place?.()).toEqual({
        timeSeconds: 10.5,
        playing: true,
        ended: false,
        endSeconds: 60,
        repeat: true,
        startSeconds: 0,
        speed: 1,
      });
      element.playbackRate = 2;
      vi.advanceTimersByTime(500);
      expect(player.place?.()?.timeSeconds).toBe(12);
    });

    it('moves on from the frame by the time since it showed', () => {
      const { player, element } = start('repeat');
      says(element, { readyState: 4, paused: false, duration: 60 });
      vi.advanceTimersByTime(1000);
      shows(10);
      vi.advanceTimersByTime(500);
      expect(player.place?.()?.timeSeconds).toBe(10.5);
    });

    it('forgets its last frame when it jumps, waits, or stops', () => {
      const { player, element } = start('repeat');
      says(element, { readyState: 4, paused: false, duration: 60 });
      for (const [index, event] of [
        'seeking',
        'waiting',
        'emptied',
        'pause',
      ].entries()) {
        shows(10 + index / 10);
        expect(player.place?.()?.timeSeconds).toBe(10 + index / 10);
        element.dispatchEvent(new Event(event));
        expect(player.place?.()).toBeUndefined();
      }
    });

    it('paused, it is where the video rests; not loaded, nowhere', () => {
      const { player, element } = start('hold');
      says(element, { readyState: 4, paused: true, duration: 60 });
      element.currentTime = 7;
      expect(player.place?.()).toEqual({
        timeSeconds: 7,
        playing: false,
        ended: false,
        endSeconds: 60,
        repeat: false,
        startSeconds: 0,
        speed: 1,
      });
      says(element, { readyState: 0 });
      expect(player.place?.()).toBeUndefined();
    });

    it('has ended once it reached its end and holds', () => {
      const { player, element } = start('hold');
      says(element, { readyState: 4, paused: true, duration: 60 });
      element.onended?.(new Event('ended'));
      expect(player.place?.()).toMatchObject({ playing: false, ended: true });
    });
  });

  describe('as the original, at the moment it reaches its end', () => {
    it('has ended as soon as the video says so, before its ended event', () => {
      const { player, element } = start('hold');
      says(element, { readyState: 4, paused: true, ended: true, duration: 60 });
      expect(player.place?.()).toMatchObject({ playing: false, ended: true });
    });
  });

  describe('as the second player of a shifted layer', () => {
    beforeEach(() => {
      vi.useFakeTimers({
        toFake: ['performance', 'setInterval', 'clearInterval'],
      });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const leading = (over: Partial<Leader> = {}): Leader => ({
      timeSeconds: 10,
      playing: true,
      ended: false,
      endSeconds: 60,
      repeat: true,
      ...over,
    });

    function following(bpm = 120) {
      const record = recordingSink();
      const { host: value } = host();
      const state: {
        leader: Leader | undefined;
        offset: TimeOffset | undefined;
      } = { leader: leading(), offset: { value: 2, unit: 'seconds' } };
      const player = createPlayer(
        {
          kind: 'video',
          sourceId,
          media: video(),
          end: 'repeat',
          follows: 's0' as SourceId,
        },
        {
          ...value,
          bpm: () => bpm,
          following: () => ({
            leader: () => state.leader,
            offset: () => state.offset,
          }),
        },
        record.sink,
      );
      const element = value.elements.querySelector('video');
      if (!element) throw new Error('no video');
      says(element, { readyState: 4, paused: false, duration: 60 });
      const pause = vi
        .spyOn(element, 'pause')
        .mockImplementation(() => undefined);
      const tick = () => {
        vi.advanceTimersByTime(100);
      };
      return {
        player,
        element,
        state,
        pause,
        shows: (mediaTime: number, presented = 1) => {
          shows(mediaTime, presented);
        },
        tick,
      };
    }

    it('nudges its speed while it is close to its place', () => {
      const { element, shows, tick } = following();
      shows(12.04);
      tick();
      expect(element.playbackRate).toBeCloseTo(0.93 + 0.02, 5);
      expect(element.currentTime).toBe(0);
    });

    it('jumps when it is far off, then leaves its readings alone for a moment', () => {
      const { element, shows, tick } = following();
      shows(30);
      tick();
      expect(element.currentTime).toBeCloseTo(12.017, 5);
      expect(element.playbackRate).toBe(1);
      element.currentTime = 0;
      shows(30);
      tick();
      expect(element.currentTime).toBe(0);
      vi.advanceTimersByTime(400);
      shows(30);
      tick();
      expect(element.currentTime).toBeCloseTo(12.017, 5);
    });

    it('rests on its place while the leader is paused, and starts again with it', () => {
      const { element, state, pause, tick } = following();
      state.leader = leading({ playing: false });
      tick();
      expect(pause).toHaveBeenCalled();
      expect(element.currentTime).toBe(12);
      says(element, { paused: true });
      play.mockClear();
      element.onpause?.(new Event('pause'));
      expect(play).not.toHaveBeenCalled();
      state.leader = leading({ timeSeconds: 20 });
      tick();
      expect(element.currentTime).toBeCloseTo(22.017, 5);
      expect(play).toHaveBeenCalledOnce();
    });

    it('after a jump that plays, plays on when the page pauses it', () => {
      const { player, element, state, tick } = following();
      state.leader = leading({ playing: false });
      tick();
      says(element, { paused: true });
      state.leader = leading({ timeSeconds: 20 });
      tick();
      expect(player.place?.()?.ended).toBe(false);
      play.mockClear();
      element.onpause?.(new Event('pause'));
      expect(play).toHaveBeenCalledOnce();
    });

    it('does nothing without a leader, an offset, or a loaded file', () => {
      const { element, state, shows, tick } = following();
      const untouched = () => {
        shows(30);
        tick();
        expect(element.currentTime).toBe(0);
      };
      state.leader = undefined;
      untouched();
      state.leader = leading();
      state.offset = undefined;
      untouched();
      state.offset = { value: 2, unit: 'seconds' };
      says(element, { readyState: 0 });
      untouched();
    });

    it('takes beats by the tempo, and frames by the rate the file has shown', () => {
      const { element, state, shows, tick } = following(60);
      state.offset = { value: 3, unit: 'beats' };
      shows(40);
      tick();
      expect(element.currentTime).toBeCloseTo(13.017, 5);
      for (let frame = 0; frame < 6; frame++)
        shows(40 + frame * 0.02, frame + 1);
      state.offset = { value: 100, unit: 'frames' };
      vi.advanceTimersByTime(SETTLE_MS + STEP_MS);
      expect(element.currentTime).toBeCloseTo(12.017, 5);
    });

    it('still counts frames at its fastest nudge', () => {
      const { element, state, shows, tick } = following();
      shows(40);
      tick();
      says(element, { playbackRate: 1.05 });
      for (let frame = 0; frame < 6; frame++)
        shows(40 + frame * 0.02, frame + 1);
      state.offset = { value: 100, unit: 'frames' };
      vi.advanceTimersByTime(600);
      expect(element.currentTime).toBeCloseTo(12.017, 5);
    });

    it('counts no frames shown faster than its fastest nudge', () => {
      const { element, state, shows, tick } = following();
      shows(40);
      tick();
      says(element, { playbackRate: 2 });
      for (let frame = 0; frame < 6; frame++)
        shows(40 + frame * 0.02, frame + 1);
      state.offset = { value: 100, unit: 'frames' };
      vi.advanceTimersByTime(600);
      expect(element.currentTime).toBeCloseTo(10.017 + 100 / ASSUMED_RATE, 5);
    });

    it('stops stepping when disposed', () => {
      const { player, element, shows, tick } = following();
      player.dispose();
      shows(30);
      tick();
      expect(element.currentTime).toBe(0);
    });
  });

  const pausedAs = (element: HTMLVideoElement, paused: boolean) =>
    Object.defineProperty(element, 'paused', {
      value: paused,
      configurable: true,
    });

  it('measures how long sending a frame took', () => {
    const { sink } = start();
    const measured = vi.fn();
    sink.measured = measured;
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(105);
    shows(0.5);
    expect(measured).toHaveBeenCalledWith({
      ownMs: 5,
      presented: 1,
      mediaTime: 0.5,
    });
  });

  it('sends a picture once: a frame still on screen is closed, not sent again', () => {
    const { frames } = start();
    shows(0.5);
    step();
    step();
    shows(0.54);
    expect(frames).toHaveLength(2);
    expect(closed).toEqual([500_000, 500_000]);
  });

  it('counts the frames the video showed, skipped ones too', () => {
    const { sink } = start();
    const measured = vi.fn<NonNullable<PlayerSink['measured']>>();
    sink.measured = measured;
    shows(1, 10);
    shows(1.1, 13);
    expect(measured.mock.calls.map(([sample]) => sample)).toEqual([
      expect.objectContaining({ presented: 10, mediaTime: 1 }),
      expect.objectContaining({ presented: 13, mediaTime: 1.1 }),
    ]);
  });

  it('keeps watching after another browser error than a refusal', () => {
    const { frames, statuses } = start();
    frameError = new DOMException('not ready', 'InvalidStateError');
    shows(0.5);
    expect(frames).toHaveLength(0);
    frameError = undefined;
    step();
    expect(frames).toHaveLength(1);
    expect(statuses.some((status) => status.detail === 'refused')).toBe(false);
  });

  it('stops watching frames on dispose', () => {
    const { player, frames } = start();
    player.dispose();
    shows(0.5);
    expect(frames).toHaveLength(0);
    expect(ticks.size).toBe(0);
  });

  it('starts nothing again on a pause at its end, or once disposed', () => {
    const atEnd = start();
    says(atEnd.element, { paused: true, ended: true });
    play.mockClear();
    atEnd.element.onpause?.(new Event('pause'));
    expect(play).not.toHaveBeenCalled();
    const gone = start();
    gone.player.dispose();
    play.mockClear();
    gone.element.onpause?.(new Event('pause'));
    expect(play).not.toHaveBeenCalled();
  });

  it('plays on when the page pauses it after a Pause, then Play', () => {
    const { element, player } = start();
    player.command('pause');
    player.command('play');
    Object.defineProperty(element, 'paused', {
      value: true,
      configurable: true,
    });
    play.mockClear();
    element.onpause?.(new Event('pause'));
    expect(play).toHaveBeenCalledOnce();
  });

  it('puts a muted video in the page and plays it', () => {
    const { element, last } = start();
    expect(element.muted).toBe(true);
    expect(element.crossOrigin).toBe('anonymous');
    expect(element.getAttribute('src')).toBe('media://a.mp4');
    expect(play).toHaveBeenCalled();
    expect(last()).toEqual({ readiness: 'loading', detail: 'checking' });
  });

  it('names a missing file', () => {
    const { last } = start('hold', video(null));
    expect(last()).toEqual({ readiness: 'failed', detail: 'missing' });
  });

  it('sends each decoded frame, and says once when they are refused', () => {
    const { frames, last, clears, statuses } = start();
    shows(0.5);
    expect(frames).toHaveLength(1);
    frameError = new DOMException('tainted', 'SecurityError');
    shows(0.54);
    shows(0.58);
    expect(last()).toEqual({ readiness: 'failed', detail: 'refused' });
    expect(
      statuses.filter((status) => status.detail === 'refused'),
    ).toHaveLength(1);
    expect(clears()).toBe(1);
    expect(ticks.size).toBe(0);
  });

  it('keeps watching when a frame is not ready yet', () => {
    const { frames } = start();
    frameError = new Error('seeking');
    shows(0.5);
    expect(frames).toHaveLength(0);
    frameError = undefined;
    step();
    expect(frames).toHaveLength(1);
  });

  it('drops states after a refusal', () => {
    const { element, last } = start();
    frameError = new DOMException('tainted', 'SecurityError');
    shows(0.5);
    element.onwaiting?.(new Event('waiting'));
    expect(last()).toEqual({ readiness: 'failed', detail: 'refused' });
  });

  it('reports playing, buffering, and errors', () => {
    const { element, last } = start();
    pausedAs(element, false);
    element.onplaying?.(new Event('playing'));
    expect(last()).toEqual({
      readiness: 'ready',
      picture: 'video',
      transport: 'playing',
    });
    element.onwaiting?.(new Event('waiting'));
    expect(last()).toEqual({ readiness: 'loading', detail: 'buffering' });
    Object.defineProperty(element, 'error', {
      value: { code: 4 },
      configurable: true,
    });
    element.onerror?.(new Event('error'));
    expect(last()).toEqual({ readiness: 'unavailable', detail: 'codec' });
  });

  it('gives its length with its state, under a second too; none when endless', () => {
    const { element, last } = start();
    pausedAs(element, false);
    says(element, { duration: 0.5 });
    element.onplaying?.(new Event('playing'));
    expect(last()).toMatchObject({ durationSeconds: 0.5 });
    says(element, { duration: Number.POSITIVE_INFINITY });
    element.onplaying?.(new Event('playing'));
    expect(last()).not.toHaveProperty('durationSeconds');
    says(element, { duration: 0 });
    element.onplaying?.(new Event('playing'));
    expect(last()).not.toHaveProperty('durationSeconds');
  });

  it('loops a file of known length itself when it repeats', () => {
    const repeat = start('repeat');
    Object.defineProperty(repeat.element, 'duration', {
      value: 10,
      configurable: true,
    });
    repeat.element.onloadedmetadata?.(new Event('loadedmetadata'));
    expect(repeat.element.loop).toBe(true);
    Object.defineProperty(repeat.element, 'duration', {
      value: Infinity,
      configurable: true,
    });
    repeat.element.onloadedmetadata?.(new Event('loadedmetadata'));
    expect(repeat.element.loop).toBe(false);
  });

  it('sends a file of unknown length back to the start on repeat', () => {
    const { element } = start('repeat');
    element.currentTime = 5;
    play.mockClear();
    element.onended?.(new Event('ended'));
    expect(element.currentTime).toBe(0);
    expect(play).toHaveBeenCalledOnce();
  });

  it('gives a playlist’s video entry the timing of its own entry', () => {
    const { host: value } = host();
    const asked: unknown[] = [];
    value.timing = (spec) => {
      asked.push(spec);
      return () => WHOLE_FILE;
    };
    const player = createPlayer(
      {
        kind: 'playlist',
        sourceId,
        entries: [{ id: 'e7' as EntryId, media: video(), seconds: 5 }],
        advance: 'sequential',
        repeat: true,
        final: 'hold',
        timing: {
          changeEvery: 'entry',
          changeCount: 1,
          transition: 'instant',
          transitionBeats: 1,
        },
      },
      value,
      recordingSink().sink,
    );
    expect(asked).toEqual([
      { sourceId, entry: 'e7' },
      { sourceId, entry: 'e7' },
    ]);
    player.dispose();
  });

  describe('with Speed, Start from and End at', () => {
    function timed(end: 'hold' | 'repeat' | 'clear', timing: VideoTiming) {
      const record = recordingSink();
      const { host: value } = host();
      let now = timing;
      value.timing = () => () => now;
      const player = createPlayer(
        { kind: 'video', sourceId, media: video(), end },
        value,
        record.sink,
      );
      const element = value.elements.querySelector('video')!;
      says(element, { duration: 40, paused: false });
      element.onloadedmetadata?.(new Event('loadedmetadata'));
      const frameAt = (mediaTime: number) => {
        shows(mediaTime);
      };
      const set = (next: VideoTiming) => {
        now = next;
        vi.advanceTimersByTime(TIMING_MS);
      };
      return { ...record, player, element, frameAt, set };
    }
    const quarter = { speed: 1, startFrom: 0.25, endAt: 0.75 };

    it('starts at Start from and loops between the points itself', () => {
      const { element, frameAt } = timed('repeat', quarter);
      expect(element.currentTime).toBe(10);
      expect(element.loop).toBe(false);
      play.mockClear();
      frameAt(29.9);
      expect(element.currentTime).toBe(10);
      frameAt(30);
      expect(element.currentTime).toBe(10);
      expect(play).toHaveBeenCalledOnce();
    });

    it('starts at a Start from under a second', () => {
      const { element } = timed('hold', { ...quarter, startFrom: 0.02 });
      expect(element.currentTime).toBeCloseTo(0.8);
    });

    it('holds at End at: paused there, ended, the picture kept', () => {
      const { element, frameAt, last, clears } = timed('hold', quarter);
      const pause = vi.spyOn(element, 'pause');
      frameAt(30);
      expect(pause).toHaveBeenCalledOnce();
      expect(last()).toMatchObject({ transport: 'ended' });
      expect(clears()).toBe(0);
      frameAt(31);
      expect(pause).toHaveBeenCalledOnce();
    });

    it('clears at End at, and Play starts again from Start from', () => {
      const { element, frameAt, clears, player } = timed('clear', quarter);
      frameAt(30);
      expect(clears()).toBe(1);
      element.currentTime = 30;
      player.command('play');
      expect(element.currentTime).toBe(10);
    });

    it('restarts at Start from', () => {
      const { element, player } = timed('repeat', quarter);
      element.currentTime = 20;
      player.command('restart');
      expect(element.currentTime).toBe(10);
    });

    it('jumps to a Start from moved past where it plays', () => {
      const { element, frameAt, set } = timed('repeat', quarter);
      set({ ...quarter, startFrom: 0.5 });
      element.currentTime = 12;
      frameAt(12);
      expect(element.currentTime).toBe(20);
    });

    it('plays at its Speed, and takes a new one without starting over', () => {
      const { element, frameAt, set } = timed('repeat', {
        ...quarter,
        speed: 2,
      });
      expect(element.playbackRate).toBe(2);
      set({ ...quarter, speed: 0.5 });
      element.currentTime = 15;
      frameAt(15);
      expect(element.playbackRate).toBe(0.5);
      expect(element.currentTime).toBe(15);
    });

    it('plays the whole file with its own loop when the points are its ends', () => {
      const { element, frameAt } = timed('repeat', {
        speed: 1,
        startFrom: 0,
        endAt: 1,
      });
      expect(element.loop).toBe(true);
      element.currentTime = 39.99;
      frameAt(39.99);
      expect(element.currentTime).toBe(39.99);
    });
  });

  it('holds or clears at the end', () => {
    const hold = start('hold');
    hold.element.onended?.(new Event('ended'));
    expect(hold.last()).toMatchObject({ transport: 'ended' });
    expect(hold.clears()).toBe(0);
    const clear = start('clear');
    clear.element.onended?.(new Event('ended'));
    expect(clear.clears()).toBe(1);
  });

  it('pauses on Pause, and plays on when the page pauses it', () => {
    const { element, player, last } = start();
    play.mockClear();
    pausedAs(element, true);
    element.onpause?.(new Event('pause'));
    expect(play).toHaveBeenCalledOnce();
    player.command('pause');
    element.onpause?.(new Event('pause'));
    expect(play).toHaveBeenCalledOnce();
    expect(last()).toMatchObject({ transport: 'paused' });
  });

  it('restarts, and plays from the start after the end', () => {
    const { element, player } = start();
    element.currentTime = 4;
    player.command('restart');
    expect(element.currentTime).toBe(0);
    element.currentTime = 9;
    player.command('play');
    expect(element.currentTime).toBe(9);
    element.onended?.(new Event('ended'));
    player.command('play');
    expect(element.currentTime).toBe(0);
  });

  it('leaves the page on dispose', () => {
    const { player, elements } = start();
    player.dispose();
    expect(elements.querySelector('video')).toBeNull();
  });

  it('hands off to the playlist at its end, waiting for Play first', () => {
    play.mockClear();
    const onEnded = vi.fn();
    const { host: value } = host();
    const entry = entryPlayer(value, {
      entry: 'e1' as EntryId,
      media: video(),
      seconds: 1,
      timed: false,
      sink: recordingSink().sink,
      onEnded,
    });
    expect(play).not.toHaveBeenCalled();
    entry.command('play');
    expect(play).toHaveBeenCalledOnce();
    value.elements.querySelector('video')?.onended?.(new Event('ended'));
    expect(onEnded).toHaveBeenCalledOnce();
  });
});

function stubLiveVideo() {
  play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(
    () => undefined,
  );
  vi.spyOn(HTMLMediaElement.prototype, 'srcObject', 'set').mockImplementation(
    () => undefined,
  );
}

describe('camera player', () => {
  let getUserMedia: ReturnType<typeof vi.fn>;
  let track: {
    label: string;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    getSettings: () => { deviceId?: string };
  };

  beforeEach(() => {
    track = {
      label: 'Desk cam',
      stop: vi.fn(),
      onended: null,
      getSettings: () => ({ deviceId: 'cam-b' }),
    };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    getUserMedia = vi.fn(() => Promise.resolve(stream));
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia },
    });
    stubLiveVideo();
  });

  function camera(paired?: string) {
    const record = recordingSink();
    const made = host(paired);
    const player = createPlayer(
      { kind: 'camera', sourceId },
      made.host,
      record.sink,
    );
    return { ...record, ...made, player };
  }

  it('waits for a camera while not paired', async () => {
    const unpaired = camera();
    await settle();
    expect(unpaired.last()).toEqual({
      readiness: 'inactive',
      detail: 'not-paired',
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('starts by itself when paired', async () => {
    const { last } = camera('cam-a');
    await settle();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { deviceId: { exact: 'cam-a' } },
    });
    expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
  });

  it('says nothing of a pairing on a Start given before its pairing is known', async () => {
    const { player, statuses } = camera();
    player.command('start');
    await settle();
    expect(statuses).not.toContainEqual({
      readiness: 'inactive',
      detail: 'not-paired',
    });
    expect(statuses.at(-1)).toEqual({
      readiness: 'ready',
      transport: 'capturing',
    });
  });

  it('stays off after a Stop given before its pairing is known', async () => {
    const { player, last } = camera('cam-a');
    player.command('stop');
    await settle();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
  });

  it('stays off after Stop until started again', async () => {
    const { player, last } = camera('cam-b');
    await settle();
    player.command('stop');
    await settle();
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
    player.command('start');
    await settle();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
  });

  describe('woken as its scene comes back', () => {
    it('starts again after a Stop', async () => {
      const { player, last } = camera('cam-b');
      await settle();
      player.command('stop');
      await settle();
      player.wake?.();
      await settle();
      expect(getUserMedia).toHaveBeenCalledTimes(2);
      expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
    });

    it('tries a failed camera again', async () => {
      getUserMedia.mockRejectedValueOnce(new Error('unplugged'));
      const { player, last } = camera('cam-b');
      await settle();
      expect(last()).toEqual({ readiness: 'failed', detail: 'disconnected' });
      player.wake?.();
      await settle();
      expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
    });

    it('opens no second camera while capturing', async () => {
      const { player } = camera('cam-b');
      await settle();
      player.wake?.();
      await settle();
      expect(getUserMedia).toHaveBeenCalledOnce();
    });

    it('opens no camera while not paired', async () => {
      const { player, last } = camera();
      await settle();
      player.wake?.();
      await settle();
      expect(getUserMedia).not.toHaveBeenCalled();
      expect(last()).toEqual({ readiness: 'inactive', detail: 'not-paired' });
    });

    it('stays off on a Stop that comes before its pairing is read', async () => {
      const { player, last } = camera('cam-b');
      await settle();
      player.command('stop');
      await settle();
      player.wake?.();
      player.command('stop');
      await settle();
      expect(getUserMedia).toHaveBeenCalledOnce();
      expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
    });

    it('opens nothing once closed', async () => {
      const { player } = camera('cam-b');
      await settle();
      player.command('stop');
      player.dispose();
      player.wake?.();
      await settle();
      expect(getUserMedia).toHaveBeenCalledOnce();
    });
  });

  it('opens the paired camera, video only, and pairs the one it got', async () => {
    const { player, last, pairs } = camera('cam-a');
    player.command('start');
    await settle();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { deviceId: { exact: 'cam-a' } },
    });
    expect(pairs).toEqual([['s1', 'cam-b', 'Desk cam']]);
    expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
  });

  it('keeps sending its frames while it captures', async () => {
    stubVideoFrames();
    const { player, frames } = camera('cam-a');
    player.command('start');
    await settle();
    shows(0.5);
    shows(0.54);
    expect(frames).toHaveLength(2);
  });

  it('holds its picture on Pause and goes on at Play, capturing still', async () => {
    const pause = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined);
    const { player, last } = camera('cam-a');
    player.command('pause');
    player.command('play');
    expect(pause).not.toHaveBeenCalled();
    await settle();
    const plays = play.mock.calls.length;
    player.command('pause');
    expect(pause).toHaveBeenCalledOnce();
    expect(play.mock.calls.length).toBe(plays);
    player.command('play');
    await settle();
    expect(play.mock.calls.length).toBe(plays + 1);
    expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
  });

  it('keeps the pairing when it got the paired camera', async () => {
    track.getSettings = () => ({ deviceId: 'cam-a' });
    const { player, pairs } = camera('cam-a');
    player.command('start');
    await settle();
    expect(pairs).toEqual([]);
  });

  it('says why it could not open', async () => {
    getUserMedia.mockRejectedValueOnce(
      new DOMException('no', 'NotAllowedError'),
    );
    const { player, last } = camera();
    player.command('start');
    await settle();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: false, video: true });
    expect(last()).toEqual({ readiness: 'failed', detail: 'permission' });
  });

  it('stops the device on Stop, and says when it is unplugged', async () => {
    const { player, last, clears } = camera('cam-b');
    player.command('start');
    await settle();
    track.onended?.();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(last()).toEqual({ readiness: 'failed', detail: 'disconnected' });
    player.command('start');
    await settle();
    player.command('stop');
    await settle();
    expect(track.stop).toHaveBeenCalledTimes(2);
    expect(clears()).toBe(2);
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
  });

  it('opens one camera for two Starts in a row', async () => {
    const { player } = camera('cam-b');
    player.command('start');
    player.command('start');
    await settle();
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('opens no second camera on Start while capturing', async () => {
    const { player } = camera('cam-b');
    player.command('start');
    await settle();
    player.command('start');
    await settle();
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('says nothing once closed before its pairing is known', async () => {
    const { player, statuses } = camera('cam-b');
    player.dispose();
    await settle();
    expect(statuses).toEqual([]);
  });

  it('Stop while starting leaves no camera on', async () => {
    const { player, last } = camera('cam-b');
    player.command('start');
    player.command('stop');
    await settle();
    expect(track.stop).toHaveBeenCalledTimes(getUserMedia.mock.calls.length);
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
  });

  it('Stop while the camera opens closes it once open', async () => {
    let open: (() => void) | undefined;
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        open = () => {
          resolve(stream);
        };
      }),
    );
    const { player, last } = camera('cam-b');
    player.command('start');
    await settle();
    player.command('stop');
    open?.();
    await settle();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
  });

  it('releases a camera disposed while its pairing is saved', async () => {
    const made = host('cam-a');
    let saved: (() => void) | undefined;
    made.host.camera.pair = () =>
      new Promise((resolve) => {
        saved = resolve;
      });
    const record = recordingSink();
    const player = createPlayer(
      { kind: 'camera', sourceId },
      made.host,
      record.sink,
    );
    player.command('start');
    await settle();
    player.dispose();
    saved?.();
    await settle();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(record.last()).not.toEqual({
      readiness: 'ready',
      transport: 'capturing',
    });
  });

  it('releases a camera that opens after dispose', async () => {
    let open: (() => void) | undefined;
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        open = () => {
          resolve(stream);
        };
      }),
    );
    const { player, statuses } = camera('cam-b');
    player.command('start');
    await settle();
    player.dispose();
    open?.();
    await settle();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(statuses.at(-1)).toEqual({
      readiness: 'loading',
      detail: 'checking',
    });
  });
});

describe('screen player', () => {
  const NOTES: ScreenSurface = {
    id: 'window:42:0',
    name: 'Notes',
    kind: 'window',
  };
  const SCREEN: ScreenSurface = {
    id: 'screen:0:0',
    name: 'Screen 1',
    kind: 'screen',
  };
  let tracks: {
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    applyConstraints: ReturnType<typeof vi.fn>;
  }[];
  let opened: [ScreenSurface, ScreenOptions][];
  let open: Mock<PlayerHost['screen']['open']>;

  beforeEach(() => {
    tracks = [];
    opened = [];
    open = vi.fn<PlayerHost['screen']['open']>((surface, options) => {
      opened.push([surface, options]);
      const track = {
        stop: vi.fn(),
        onended: null,
        applyConstraints: vi.fn(() => Promise.resolve()),
      };
      tracks.push(track);
      return Promise.resolve({
        getTracks: () => [track],
        getVideoTracks: () => [track],
      } as unknown as MediaStream);
    });
    stubLiveVideo();
  });

  function screen(picked?: ScreenSurface, cursor = false) {
    const record = recordingSink();
    let pick = picked;
    const made = host();
    made.host.screen = { pick: () => pick, open };
    const player = createPlayer(
      { kind: 'screen', sourceId, fps: 30, cursor },
      made.host,
      record.sink,
    );
    return {
      ...record,
      player,
      repick: (next: ScreenSurface) => {
        pick = next;
      },
    };
  }

  it('waits, capturing nothing, while no surface is chosen', async () => {
    const { last } = screen();
    await settle();
    expect(last()).toEqual({ readiness: 'inactive', detail: 'not-paired' });
    expect(open).not.toHaveBeenCalled();
  });

  it('starts by itself on its pick, at its frame rate', async () => {
    const { last } = screen(NOTES);
    await settle();
    expect(opened).toEqual([[NOTES, { fps: 30, cursor: false }]]);
    expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
  });

  it('opens nothing again for Start on the same surface', async () => {
    const { player } = screen(NOTES);
    await settle();
    player.command('start');
    await settle();
    expect(open).toHaveBeenCalledOnce();
  });

  it('a new pick stops the old capture and opens the new one', async () => {
    const { player, repick } = screen(NOTES);
    await settle();
    repick(SCREEN);
    player.command('start');
    await settle();
    expect(tracks[0]?.stop).toHaveBeenCalledOnce();
    expect(opened.map(([surface]) => surface)).toEqual([NOTES, SCREEN]);
  });

  it('a new pick while one opens replaces it, and the first is released', async () => {
    const { player, repick, last } = screen(NOTES);
    repick(SCREEN);
    player.command('start');
    await settle();
    expect(opened.map(([surface]) => surface)).toEqual([NOTES, SCREEN]);
    expect(tracks[0]?.stop).toHaveBeenCalledOnce();
    expect(tracks[1]?.stop).not.toHaveBeenCalled();
    expect(last()).toEqual({ readiness: 'ready', transport: 'capturing' });
  });

  it('Stop releases the capture and waits', async () => {
    const { player, last, clears } = screen(NOTES);
    await settle();
    const before = clears();
    player.command('stop');
    expect(tracks[0]?.stop).toHaveBeenCalledOnce();
    expect(clears()).toBe(before + 1);
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
  });

  it('says disconnected when the window closes', async () => {
    const { last } = screen(NOTES);
    await settle();
    tracks[0]?.onended?.();
    expect(tracks[0]?.stop).toHaveBeenCalledOnce();
    expect(last()).toEqual({ readiness: 'failed', detail: 'disconnected' });
  });

  it('says disconnected when the surface has gone', async () => {
    open.mockReturnValueOnce(
      Promise.reject(new DOMException('Notes', 'NotFoundError')),
    );
    const { last } = screen(NOTES);
    await settle();
    expect(last()).toEqual({ readiness: 'failed', detail: 'disconnected' });
  });

  it('says nothing of a failed open after Stop', async () => {
    open.mockReturnValueOnce(
      Promise.reject(new DOMException('Notes', 'NotAllowedError')),
    );
    const { player, last } = screen(NOTES);
    player.command('stop');
    await settle();
    expect(last()).toEqual({ readiness: 'inactive', transport: 'stopped' });
  });

  it('says why when the capture is refused', async () => {
    open.mockReturnValueOnce(
      Promise.reject(new DOMException('Notes', 'NotAllowedError')),
    );
    const { last } = screen(NOTES);
    await settle();
    expect(last()).toEqual({ readiness: 'failed', detail: 'permission' });
  });

  it('releases a capture that opens after dispose', async () => {
    const { player } = screen(NOTES);
    player.dispose();
    await settle();
    expect(tracks[0]?.stop).toHaveBeenCalledOnce();
  });

  it('asks the running capture for a new frame rate', async () => {
    const { player } = screen(NOTES);
    await settle();
    const kept = player.update?.({
      kind: 'screen',
      sourceId,
      fps: 12,
      cursor: false,
    });
    expect(kept).toBe(true);
    expect(tracks[0]?.applyConstraints).toHaveBeenCalledWith({
      frameRate: { ideal: 12, max: 12 },
    });
  });

  it('needs a new capture for a new cursor choice', async () => {
    const { player } = screen(NOTES);
    await settle();
    expect(
      player.update?.({ kind: 'screen', sourceId, fps: 30, cursor: true }),
    ).toBe(false);
  });

  it('opens nothing on a wake once disposed', async () => {
    const { player } = screen(NOTES);
    await settle();
    player.dispose();
    player.wake?.();
    await settle();
    expect(open).toHaveBeenCalledOnce();
  });

  it('keeps a new frame rate for later while nothing captures', () => {
    const { player } = screen();
    expect(
      player.update?.({ kind: 'screen', sourceId, fps: 12, cursor: false }),
    ).toBe(true);
  });

  it('wakes on its pick after Stop, and not without one', async () => {
    const picked = screen(NOTES);
    await settle();
    picked.player.command('stop');
    picked.player.wake?.();
    await settle();
    expect(open).toHaveBeenCalledTimes(2);
    const none = screen();
    none.player.wake?.();
    await settle();
    expect(open).toHaveBeenCalledTimes(2);
  });
});
